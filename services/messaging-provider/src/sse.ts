export const sseEvent = (id: string, data: unknown): string =>
  `id: ${id}\nevent: message\ndata: ${JSON.stringify(data)}\n\n`;

export const sseComment = (text: string): string => `: ${text}\n\n`;
