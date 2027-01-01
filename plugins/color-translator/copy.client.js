export async function copyText(text) {
  if (navigator.clipboard) return navigator.clipboard.writeText(text);
  // A page opened over plain http has no clipboard of its own.
  const field = Object.assign(document.createElement("textarea"), { value: text });
  field.style.cssText = "position: fixed; opacity: 0";
  document.body.append(field);
  field.select();
  const isCopied = document.execCommand("copy");
  field.remove();
  if (!isCopied) throw new Error("The browser didn't let the text be copied");
}
