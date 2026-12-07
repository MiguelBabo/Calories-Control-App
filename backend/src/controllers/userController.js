export function createUserController({ authService, userRepository }) {
  return {
    async create(req, res) {
      const user = await authService.createUser(req.body);
      res.status(201).json({ user });
    },

    async list(_req, res) {
      res.json({ users: await userRepository.list() });
    },
  };
}
