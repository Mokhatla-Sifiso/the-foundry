export const TITLE_PATTERN =
  /^(build|chore|ci|docs|feat|fix|perf|refactor|revert|style|test)(\([a-z0-9][a-z0-9 ,./-]*\))?!?: \S.*$/;

export const TITLE_ADVICE =
  "The title must read as type(scope): what changed, for example fix(proxy): keep the gate.";

const commitlintSettings = {
  extends: ["@commitlint/config-conventional"],
  defaultIgnores: false,
  plugins: [{ rules: { title: ({ header }) => [TITLE_PATTERN.test(header ?? ""), TITLE_ADVICE] } }],
  rules: {
    title: [2, "always"],
    "header-max-length": [0],
    "header-trim": [0],
    "subject-case": [0],
    "subject-full-stop": [0],
    "body-leading-blank": [0],
    "body-max-line-length": [0],
    "footer-leading-blank": [0],
    "footer-max-line-length": [0],
  },
};

export default commitlintSettings;
