// Everything about Bartosz lives here. To fill a gap, replace todo('...') with
// the finished text or link. Nothing else has to change.
export interface Todo {
  todo: string;
}
export type Field = string | Todo;
const todo = (what: string): Todo => ({ todo: what });
export const isTodo = (field: Field): field is Todo => typeof field !== 'string';

export const about = {
  name: 'Bartosz' as string,
  /** Two or three sentences. */
  bio: todo('short bio, two or three sentences') as Field,
  /** Address of the CV, for example a PDF in public/. */
  cvUrl: todo('link to the CV') as Field,
  /** Address of a public profile or form. No email and no phone. */
  contactUrl: todo('contact link, for example a public profile') as Field,
  contactLabel: 'Get in touch',
};
