export const defaultAndroidTag = "v1.0.0-rc.11";

export function androidRelease(tag?: string) {
  const version =
    tag && /^v\d+\.\d+\.\d+(?:-rc\.\d+)?$/.test(tag) ? tag : defaultAndroidTag;
  return (
    "https://github.com/BenGWeeks/niblie/releases/download/" +
    version +
    "/Niblie.apk"
  );
}
export const androidDownload = androidRelease();

export type PhoneLinks = {
  server?: string;
  join?: string;
  android?: string;
};
export const testFlightApp =
  "https://apps.apple.com/app/testflight/id899247664";

export function testFlightJoin(value?: string) {
  return value &&
    /^https:\/\/testflight\.apple\.com\/join\/[a-zA-Z0-9]{6,24}$/.test(value)
    ? value
    : undefined;
}

export function mobilePlatform(agent: string, touchPoints = 0) {
  if (/android/i.test(agent)) return "android";
  if (
    /iphone|ipod|ipad/i.test(agent) ||
    (/Macintosh/.test(agent) && touchPoints > 1)
  )
    return "ios";
  return null;
}
