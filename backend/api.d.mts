import type { IncomingMessage, ServerResponse } from 'node:http'

export function createApiHandler(): (
  req: IncomingMessage,
  res: ServerResponse,
  next?: (error?: Error) => void,
) => void
