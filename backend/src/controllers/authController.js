export function createAuthController(authService) {
  return {
    async login(req, res) {
      const { email, password } = req.body;
      res.json(await authService.login(email, password));
    },

    me(req, res) {
      res.json({ user: req.user });
    },

    async changePassword(req, res) {
      const { currentPassword, newPassword } = req.body;
      await authService.changePassword(req.user.id, currentPassword, newPassword);
      res.status(204).end();
    },
  };
}
