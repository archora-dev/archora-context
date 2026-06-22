import { noop } from '../shared/utils';

export interface User {
  id: string;
  name: string;
}

export function makeUser(name: string): User {
  noop();
  return { id: name.toLowerCase(), name };
}
