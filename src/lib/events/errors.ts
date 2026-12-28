// Shared by event writes and reactions. Hidden, removed, and missing events all raise this.
export class EventNotFoundError extends Error {
  constructor() {
    super('This event is not available.')
    this.name = 'EventNotFoundError'
  }
}
