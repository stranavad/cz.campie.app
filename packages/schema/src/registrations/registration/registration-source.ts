// Where a Registration came from: submitted by guardians on Campie's public form, submitted through the
// versioned external API, or entered by an admin. Set by the API when the Registration is created, never
// taken from the request.
export const REGISTRATION_SOURCES = ['public', 'api', 'admin'] as const;

export type RegistrationSource = (typeof REGISTRATION_SOURCES)[number];
