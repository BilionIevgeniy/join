// Public API of the contacts feature (ADR 0009).
export { ContactService } from './data-access/contact.service';
export type { Contact } from './domain/contact.model';
export { saveErrorMessage } from './domain/save-error-message';
