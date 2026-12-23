// The one list of credential shapes. The context mask hides them and the privacy rule fails on them,
// so a shape added here reaches both. A shape that opens on a letter needs a word boundary before it,
// so a word such as "risk-assessment" is not read as an "sk-" key.
const SHAPES = [
  String.raw`\bsk-(?:ant-)?[A-Za-z0-9_-]{8,}`,
  String.raw`\bghp_[A-Za-z0-9]{8,}`,
  String.raw`\bgithub_pat_[A-Za-z0-9_]{8,}`,
  String.raw`\bAKIA[A-Z0-9]{12,}`,
  String.raw`\bxox[abprs]-[A-Za-z0-9-]{8,}`,
  String.raw`\bAIza[0-9A-Za-z_-]{30,}`,
  String.raw`-----BEGIN [A-Z ]*PRIVATE KEY-----`,
];

/** Every credential shape as one regular expression source, with no capture group. */
export const CREDENTIAL_SOURCE = `(?:${SHAPES.join("|")})`;
