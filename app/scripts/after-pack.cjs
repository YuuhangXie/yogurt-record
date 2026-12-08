const { join } = require('node:path')
const { copyFile, mkdir } = require('node:fs/promises')

module.exports = async context => {
  const mac = context.electronPlatformName === 'darwin'
  const bundle = join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`)
  const resources = mac ? join(bundle, 'Contents', 'Resources') : join(context.appOutDir, 'resources')
  const ocr = join(resources, 'screen-ocr')
  await mkdir(ocr, { recursive: true })
  await Promise.all(['eng', 'chi_sim'].map(code => {
    const name = `${code}.traineddata.gz`
    return copyFile(require.resolve(`@tesseract.js-data/${code}/4.0.0_best_int/${name}`), join(ocr, name))
  }))
  if (context.electronPlatformName === 'darwin') {
    require('./mac-uuid.cjs').rewriteApp(bundle)
  } else {
    await require('./linux-launcher.cjs')(context)
    await require('./windows-runtime.cjs')(context)
  }
}
