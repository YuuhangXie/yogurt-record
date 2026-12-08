#import <Cocoa/Cocoa.h>
#import <Sparkle/Sparkle.h>
#include <node_api.h>

typedef void (^UpdateReply)(SPUUserUpdateChoice);

static void DeliverEvent(napi_env env, napi_value callback, void *context, void *data) {
    NSArray *event = CFBridgingRelease(data);
    if (!env || !callback) return;
    napi_value receiver, args[2];
    napi_get_undefined(env, &receiver);
    napi_create_string_utf8(env, [event[0] UTF8String], NAPI_AUTO_LENGTH, &args[0]);
    if ([event[1] isKindOfClass:[NSNumber class]]) {
        napi_create_double(env, [event[1] doubleValue], &args[1]);
    } else {
        napi_create_string_utf8(env, [event[1] UTF8String], NAPI_AUTO_LENGTH, &args[1]);
    }
    napi_call_function(env, receiver, callback, 2, args, NULL);
}

@interface YogurtUpdater : NSObject<SPUUserDriver, SPUUpdaterDelegate>
@property(nonatomic) SPUUpdater *updater;
@property(nonatomic, copy) NSString *feed;
@property(nonatomic, copy) NSString *version;
@property(nonatomic, copy) NSString *failure;
@property(nonatomic, copy) dispatch_block_t cancellation;
@property(nonatomic, copy) UpdateReply ready;
@property(nonatomic) napi_threadsafe_function events;
@property(nonatomic) BOOL cancelled;
@property(nonatomic) uint64_t downloaded;
@property(nonatomic) uint64_t size;
@end

@implementation YogurtUpdater

- (void)emit:(NSString *)name value:(id)value {
    if (!self.events) return;
    void *data = (void *)CFBridgingRetain(@[name, value]);
    if (napi_call_threadsafe_function(self.events, data, napi_tsfn_nonblocking) != napi_ok) CFRelease(data);
}

- (BOOL)beginWithFeed:(NSString *)feed version:(NSString *)version events:(napi_threadsafe_function)events {
    if (self.events) return NO;
    self.feed = feed;
    self.version = version;
    self.failure = nil;
    self.cancelled = NO;
    self.downloaded = 0;
    self.size = 0;
    self.events = events;
    if (!self.updater) {
        NSBundle *bundle = NSBundle.mainBundle;
        self.updater = [[SPUUpdater alloc] initWithHostBundle:bundle applicationBundle:bundle userDriver:self delegate:self];
        NSError *error = nil;
        if (![self.updater startUpdater:&error]) {
            self.updater = nil;
            [self end:error.localizedDescription];
            return YES;
        }
    }
    if (!self.updater.canCheckForUpdates) {
        [self end:@"Sparkle already has an update in progress"];
        return YES;
    }
    [self.updater checkForUpdates];
    return YES;
}

- (void)end:(NSString *)failure {
    if (!self.events) return;
    self.cancellation = nil;
    self.ready = nil;
    if (self.cancelled) [self emit:@"cancelled" value:@""];
    else [self emit:@"error" value:failure ?: @"Sparkle finished without an update"];
    napi_release_threadsafe_function(self.events, napi_tsfn_release);
    self.events = NULL;
}

- (void)cancel {
    if (!self.events || self.cancelled) return;
    self.cancelled = YES;
    if (self.ready) [self finish:SPUUserUpdateChoiceSkip];
    else if (self.cancellation) self.cancellation();
}

- (BOOL)finish:(SPUUserUpdateChoice)choice {
    UpdateReply reply = self.ready;
    if (!reply) return NO;
    self.ready = nil;
    reply(choice);
    return YES;
}

- (NSString *)feedURLStringForUpdater:(SPUUpdater *)updater { return self.feed; }

- (void)updater:(SPUUpdater *)updater didFinishUpdateCycleForUpdateCheck:(SPUUpdateCheck)check error:(NSError *)error {
    [self end:self.failure ?: error.localizedDescription];
}

- (void)showUpdatePermissionRequest:(SPUUpdatePermissionRequest *)request reply:(void (^)(SUUpdatePermissionResponse *))reply {
    reply([[SUUpdatePermissionResponse alloc] initWithAutomaticUpdateChecks:NO sendSystemProfile:NO]);
}

- (void)showUserInitiatedUpdateCheckWithCancellation:(dispatch_block_t)cancellation { self.cancellation = cancellation; }

- (void)showUpdateFoundWithAppcastItem:(SUAppcastItem *)item state:(SPUUserUpdateState *)state reply:(UpdateReply)reply {
    self.cancellation = nil;
    if (!self.cancelled && !item.informationOnlyUpdate && [item.displayVersionString isEqualToString:self.version]) {
        reply(SPUUserUpdateChoiceInstall);
    } else {
        self.failure = @"The Sparkle feed does not match the selected release";
        reply(state.stage == SPUUserUpdateStageInstalling ? SPUUserUpdateChoiceSkip : SPUUserUpdateChoiceDismiss);
    }
}

- (void)showUpdateReleaseNotesWithDownloadData:(SPUDownloadData *)data {}
- (void)showUpdateReleaseNotesFailedToDownloadWithError:(NSError *)error {}
- (void)showUpdateNotFoundWithError:(NSError *)error acknowledgement:(dispatch_block_t)acknowledgement {
    self.failure = error.localizedDescription;
    acknowledgement();
}
- (void)showUpdaterError:(NSError *)error acknowledgement:(dispatch_block_t)acknowledgement {
    self.failure = error.localizedDescription;
    acknowledgement();
}
- (void)showDownloadInitiatedWithCancellation:(dispatch_block_t)cancellation {
    self.cancellation = cancellation;
    if (self.cancelled) cancellation();
}
- (void)showDownloadDidReceiveExpectedContentLength:(uint64_t)length { self.size = length; }
- (void)showDownloadDidReceiveDataOfLength:(uint64_t)length {
    self.downloaded += length;
    if (self.size && !self.cancelled) [self emit:@"progress" value:@(MIN(99, 100.0 * self.downloaded / self.size))];
}
- (void)showDownloadDidStartExtractingUpdate { self.cancellation = nil; }
- (void)showExtractionReceivedProgress:(double)progress {}
- (void)showReadyToInstallAndRelaunch:(UpdateReply)reply {
    if (self.cancelled) reply(SPUUserUpdateChoiceSkip);
    else {
        self.ready = reply;
        [self emit:@"ready" value:@""];
    }
}
- (void)showInstallingUpdateWithApplicationTerminated:(BOOL)terminated retryTerminatingApplication:(dispatch_block_t)retry {}
- (void)showUpdateInstalledAndRelaunched:(BOOL)relaunched acknowledgement:(dispatch_block_t)acknowledgement { acknowledgement(); }
- (void)dismissUpdateInstallation {}
@end

static YogurtUpdater *driver;

static NSString *StringArgument(napi_env env, napi_value value) {
    char buffer[4096];
    size_t length;
    if (napi_get_value_string_utf8(env, value, NULL, 0, &length) != napi_ok || length >= sizeof(buffer)) return nil;
    if (napi_get_value_string_utf8(env, value, buffer, sizeof(buffer), &length) != napi_ok) return nil;
    return [[NSString alloc] initWithBytes:buffer length:length encoding:NSUTF8StringEncoding];
}

static napi_value Start(napi_env env, napi_callback_info info) {
    size_t count = 3;
    napi_value args[3], result;
    BOOL started = NO;
    if (napi_get_cb_info(env, info, &count, args, NULL, NULL) == napi_ok && count == 3) {
        NSString *feed = StringArgument(env, args[0]), *version = StringArgument(env, args[1]);
        napi_value name;
        napi_threadsafe_function events;
        napi_create_string_utf8(env, "Sparkle update", NAPI_AUTO_LENGTH, &name);
        if (feed && version && napi_create_threadsafe_function(env, args[2], NULL, name, 0, 1, NULL, NULL, NULL, DeliverEvent, &events) == napi_ok) {
            napi_unref_threadsafe_function(env, events);
            if (!driver) driver = [YogurtUpdater new];
            started = [driver beginWithFeed:feed version:version events:events];
            if (!started) napi_release_threadsafe_function(events, napi_tsfn_abort);
        }
    }
    napi_get_boolean(env, started, &result);
    return result;
}

static napi_value Cancel(napi_env env, napi_callback_info info) {
    napi_value result;
    [driver cancel];
    napi_get_undefined(env, &result);
    return result;
}

static napi_value Install(napi_env env, napi_callback_info info) {
    napi_value result;
    napi_get_boolean(env, [driver finish:SPUUserUpdateChoiceInstall], &result);
    return result;
}

NAPI_MODULE_INIT() {
    napi_property_descriptor methods[] = {
        {"start", NULL, Start, NULL, NULL, NULL, napi_default, NULL},
        {"cancel", NULL, Cancel, NULL, NULL, NULL, napi_default, NULL},
        {"install", NULL, Install, NULL, NULL, NULL, napi_default, NULL},
    };
    napi_define_properties(env, exports, 3, methods);
    return exports;
}
