export function perspectiveStyleLabel(style: string) {
  if (style === "Architectural Illustration") return "Architectural";
  return style === "AI Diorama" ? "Diorama" : style;
}
