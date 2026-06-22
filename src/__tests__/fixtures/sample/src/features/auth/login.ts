import { makeUser, type User } from '../../entities/user';
import { formatId } from '../../shared/utils';

export function login(name: string): User {
  const user = makeUser(name);
  return { ...user, id: formatId(user.id) };
}
