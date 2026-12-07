// password_hash is never part of the public columns: it only leaves the repository
// through the *WithHash methods, used by the auth service.
const PUBLIC_COLUMNS = ['id', 'name', 'email', 'role', 'created_at'];

export function createUserRepository(db) {
  return {
    findByEmailWithHash: (email) => db('users').where({ email }).first(),

    findByIdWithHash: (id) => db('users').where({ id }).first(),

    findById: (id) => db('users').select(PUBLIC_COLUMNS).where({ id }).first(),

    async emailExists(email) {
      const row = await db('users').select('id').where({ email }).first();
      return Boolean(row);
    },

    async create({ name, email, passwordHash, role }) {
      const [user] = await db('users')
        .insert({ name, email, password_hash: passwordHash, role })
        .returning(PUBLIC_COLUMNS);
      return user;
    },

    list: () => db('users').select(PUBLIC_COLUMNS).orderBy('created_at', 'asc'),

    updatePasswordHash: (id, passwordHash) =>
      db('users').where({ id }).update({ password_hash: passwordHash, updated_at: db.fn.now() }),
  };
}
