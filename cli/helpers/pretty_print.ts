const styled = (colour: string) => (text: string) =>
  process.env.NO_COLOR ? text : `${colour}${text}\x1b[0m`;

export const c = {
  red: styled("\x1b[31m"),
  blue: styled("\x1b[34m"),
  green: styled("\x1b[32m"),
  dim: styled("\x1b[90m"),
};

export const printError = (text: string) => console.error(c.red(text));
export const printSuccess = (text: string) => console.log(c.green(text));
export const printInfo = (text: string) => console.log(c.dim(text));
