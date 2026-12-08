export * from "./format";

/** "20:59" in ET */
export function etClockShort(): string {
  return new Date().toLocaleTimeString("en-US", { timeZone: "America/New_York", hour12: false, hour: "2-digit", minute: "2-digit" });
}
