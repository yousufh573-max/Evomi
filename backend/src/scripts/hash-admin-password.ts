import { emitKeypressEvents } from "node:readline";
import bcrypt from "bcryptjs";

function readHiddenPassword(prompt: string): Promise<string> {
  if (!process.stdin.isTTY || !process.stdin.setRawMode) {
    throw new Error("Run this command in an interactive terminal.");
  }
  emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdin.resume();
  process.stdout.write(prompt);

  return new Promise((resolve, reject) => {
    let value = "";
    const finish = (error?: Error) => {
      process.stdin.off("keypress", onKey);
      process.stdin.setRawMode(false);
      process.stdin.pause();
      process.stdout.write("\n");
      if (error) reject(error);
      else resolve(value);
    };
    const onKey = (character: string, key: { name?: string; ctrl?: boolean; meta?: boolean }) => {
      if (key.ctrl && key.name === "c") return finish(new Error("Cancelled."));
      if (key.name === "return" || key.name === "enter") return finish();
      if (key.name === "backspace") value = value.slice(0, -1);
      else if (!key.ctrl && !key.meta && character && !/\p{Cc}/u.test(character)) value += character;
    };
    process.stdin.on("keypress", onKey);
  });
}

try {
  const password = await readHiddenPassword("Admin password (hidden): ");
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new Error("Use at least 12 characters and at most 72 UTF-8 bytes.");
  }
  const confirmation = await readHiddenPassword("Confirm password (hidden): ");
  if (password !== confirmation) throw new Error("Passwords did not match.");
  console.log(await bcrypt.hash(password, 12));
} catch (error) {
  console.error(error instanceof Error ? error.message : "Could not create a bcrypt hash.");
  process.exitCode = 1;
}
