/** An unbiased 1 to 6. Bytes above 251 are redrawn because 252 is the last multiple of 6. */
export function rollDie(): number {
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte);
  while (byte[0]! >= 252);
  return (byte[0]! % 6) + 1;
}
