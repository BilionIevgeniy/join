// Public API of the contacts feature (ADR 0009).
export { ContactService } from './data-access/contact.service';
export type { ContactRow } from './data-access/contact.mapper';
export { toContact } from './data-access/contact.mapper';
export type { Contact } from './domain/contact.model';
export { saveErrorMessage } from './domain/save-error-message';
