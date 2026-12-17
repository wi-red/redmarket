export type Logger = {
  info: (data: object, message: string) => void;
  error: (data: object, message: string) => void;
};

export const log: Logger = {
  info: (data, message) => console.info(message, JSON.stringify(data)),
  error: (data, message) => console.error(message, JSON.stringify(data)),
};
