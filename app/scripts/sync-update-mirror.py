"""Publish verified GitHub release installers to the project COS mirror."""

import base64
import hashlib
import json
import os
import re
import subprocess
import tempfile
import time
from pathlib import Path
from urllib.error import HTTPError
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from qcloud_cos import CosConfig, CosS3Client
from qcloud_cos.cos_exception import CosServiceError


REPOSITORY = "YuuhangXie/yogurt-record"
RELEASES = f"https://github.com/{REPOSITORY}/releases"
REGION = "ap-hongkong"
BUCKET = "pages-1301154252"
PREFIX = "yogurt-record"
ORIGIN = f"https://{BUCKET}.cos.{REGION}.myqcloud.com/{PREFIX}/"
INSTALLERS = {"Yogurt-mac-arm64.dmg", "Yogurt-windows-x64.exe"}
SPARKLE = {"Yogurt-mac-arm64.zip", "sparkle.xml", "sparkle-github.xml"}
MANIFEST = "update-manifest.json"
METADATA_LIMIT = 32 * 1024
PUBLIC_KEY = Path(__file__).resolve().parent.parent / "src/main/release-public-key.json"
TAG = re.compile(r"v(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)(?:-beta\.([1-9][0-9]*))?")


def latest_releases():
    pages = json.loads(subprocess.check_output([
        "gh", "api", "--paginate", "--slurp", f"repos/{REPOSITORY}/releases?per_page=100",
    ]))
    latest = {}
    for page in pages:
        for release in page:
            version = TAG.fullmatch(release["tag_name"])
            if release["draft"] or not version:
                continue
            beta = version[4] is not None
            if release["prerelease"] != beta:
                continue
            files = {entry["name"]: entry for entry in release["assets"] if entry["state"] == "uploaded"}
            if not (INSTALLERS | {MANIFEST}).issubset(files):
                continue
            order = tuple(int(part or 0) for part in version.groups())
            channel = "beta" if beta else "stable"
            if channel not in latest or order > latest[channel][0]:
                latest[channel] = (order, release["tag_name"], files)
    return latest


def read_manifest(raw, work):
    if len(raw) > METADATA_LIMIT:
        raise ValueError("Release manifest exceeds the size limit")
    envelope = json.loads(raw)
    payload = envelope["payload"].encode("utf-8")
    (work / "payload").write_bytes(payload)
    (work / "signature").write_bytes(base64.b64decode(envelope["signature"], validate=True))
    result = subprocess.run([
        "openssl", "pkeyutl", "-verify", "-pubin", "-keyform", "DER", "-inkey", str(work / "key.der"),
        "-rawin", "-in", str(work / "payload"), "-sigfile", str(work / "signature"),
    ], capture_output=True)
    if result.returncode:
        raise ValueError("Invalid release manifest signature")
    return json.loads(payload)


def mirror_client():
    oidc_url = os.environ["ACTIONS_ID_TOKEN_REQUEST_URL"]
    query = urlencode({"audience": "yogurt-record-cos-prod"})
    request = Request(f"{oidc_url}{'&' if '?' in oidc_url else '?'}{query}")
    request.add_unredirected_header("Authorization", "Bearer " + os.environ["ACTIONS_ID_TOKEN_REQUEST_TOKEN"])
    with urlopen(request, timeout=30) as response:
        token = json.load(response)["value"]
    body = json.dumps({
        "ProviderId": "YogurtGitHub",
        "RoleArn": os.environ["YOGURT_COS_ROLE_ARN"],
        "RoleSessionName": f"github-{os.environ['GITHUB_RUN_ID']}",
        "DurationSeconds": 1800,
        "WebIdentityToken": token,
    }).encode()
    request = Request("https://sts.tencentcloudapi.com", data=body, headers={
        "Authorization": "SKIP",
        "Content-Type": "application/json",
        "X-TC-Action": "AssumeRoleWithWebIdentity",
        "X-TC-Region": "ap-guangzhou",
        "X-TC-Timestamp": str(int(time.time())),
        "X-TC-Version": "2018-08-13",
    })
    with urlopen(request, timeout=30) as response:
        result = json.load(response)["Response"]
    if "Error" in result:
        raise RuntimeError(f"Tencent STS: {result['Error']['Code']} (request {result['RequestId']})")
    credentials = result["Credentials"]
    return CosS3Client(CosConfig(
        Region=REGION, SecretId=credentials["TmpSecretId"], SecretKey=credentials["TmpSecretKey"],
        Token=credentials["Token"], Scheme="https", Timeout=120,
    ))


def public_object(key, headers=None):
    try:
        return urlopen(Request(ORIGIN + key, headers=headers or {}), timeout=30)
    except HTTPError as error:
        if error.code != 404:
            raise
        error.close()
        return None


def installer_available(key, size, digest):
    response = public_object(key, {"Range": "bytes=0-0"})
    if response is None:
        return False
    with response:
        if (response.status != 206 or response.headers.get("Content-Range") != f"bytes 0-0/{size}"
                or response.headers.get("x-cos-meta-sha256") != digest or len(response.read(2)) != 1):
            raise RuntimeError(f"COS object does not match signed metadata: {key}")
    return True


def read_pointer(key):
    response = public_object(key, {"Cache-Control": "no-cache"})
    if response is None:
        return None
    with response:
        return response.read(METADATA_LIMIT + 1)


def publish_installer(client, tag, name, size, digest, work):
    key = f"{tag}/{name}"
    if not installer_available(key, size, digest):
        file = work / name
        subprocess.run([
            "curl", "--fail", "--silent", "--show-error", "--location", "--proto", "=https",
            "--retry", "3", "--connect-timeout", "15", "--max-time", "300", "--output", str(file),
            f"{RELEASES}/download/{key}",
        ], check=True)
        with file.open("rb") as body:
            if file.stat().st_size != size or hashlib.file_digest(body, "sha256").hexdigest() != digest:
                raise ValueError(f"GitHub installer does not match signed metadata: {key}")
            body.seek(0)
            client.put_object(
                Bucket=BUCKET, Key=f"{PREFIX}/{key}", Body=body, EnableMD5=True, ForbidOverwrite="true",
                Metadata={"x-cos-meta-sha256": digest}, CacheControl="public, max-age=31536000, immutable",
                ContentType="application/octet-stream", ContentDisposition=f'attachment; filename="{name}"',
            )
        file.unlink()
    if not installer_available(key, size, digest):
        raise RuntimeError(f"COS installer is unavailable after upload: {key}")
    print(f"Verified public installer {key}", flush=True)


def publish_channel(client, channel, tag, files, work):
    with urlopen(f"{RELEASES}/download/{tag}/{MANIFEST}", timeout=30) as response:
        raw = response.read(METADATA_LIMIT + 1)
    manifest = read_manifest(raw, work)
    if manifest["repository"] != f"https://github.com/{REPOSITORY}" or f"v{manifest['version']}" != tag:
        raise ValueError(f"Release manifest does not match {tag}")
    installers = manifest["assets"]
    names = {item["name"] for item in installers}
    if len(installers) != len(names) or names not in (INSTALLERS, INSTALLERS | SPARKLE):
        raise ValueError(f"Unexpected update assets in {tag}")
    for item in installers:
        name, size, digest = item["name"], item["size"], item["sha256"]
        if name not in files:
            raise ValueError(f"Missing GitHub update asset: {tag}/{name}")
        if (type(size) is not int or not 0 < size <= 5_000_000_000 or not re.fullmatch(r"[0-9a-f]{64}", digest)
                or size != files[name]["size"] or files[name].get("digest") != f"sha256:{digest}"):
            raise ValueError(f"GitHub metadata does not match the signed installer: {tag}/{name}")
    for item in installers:
        publish_installer(client, tag, item["name"], item["size"], item["sha256"], work)

    key = f"{channel}.json"
    if read_pointer(key) != raw:
        client.put_object(
            Bucket=BUCKET, Key=f"{PREFIX}/{key}", Body=raw, EnableMD5=True,
            ContentType="application/json", CacheControl="no-cache, max-age=0, must-revalidate",
        )
    if read_pointer(key) != raw:
        raise RuntimeError(f"COS channel manifest differs from GitHub: {key}")
    print(f"Published {tag} at {ORIGIN}{key}", flush=True)
    with open(os.environ["GITHUB_STEP_SUMMARY"], "a") as summary:
        summary.write(f"- [{channel} · {tag}]({ORIGIN}{key})\n")


def main():
    latest = latest_releases()
    if not latest:
        raise RuntimeError("No published GitHub releases with signed update manifests")
    client = mirror_client()
    with tempfile.TemporaryDirectory() as directory:
        work = Path(directory)
        (work / "key.der").write_bytes(base64.b64decode(json.loads(PUBLIC_KEY.read_text())["publicKey"]))
        for channel, (_, tag, files) in sorted(latest.items()):
            publish_channel(client, channel, tag, files, work)


if __name__ == "__main__":
    try:
        main()
    except CosServiceError as error:
        raise SystemExit(f"COS: {error.get_error_code()} (request {error.get_request_id()})") from None
