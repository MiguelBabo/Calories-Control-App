export function createAdminFoodController(service) {
  return {
    async list(req, res) {
      res.json(await service.list(req.validated.query));
    },
    async get(req, res) {
      res.json(await service.get(req.validated.params.id));
    },
    async update(req, res) {
      res.json(await service.update(req.user.id, req.validated.params.id, req.body));
    },
    async approve(req, res) {
      res.json(await service.approve(req.user.id, req.validated.params.id));
    },
    async makeDefault(req, res) {
      res.json(await service.makeDefault(req.validated.params.id));
    },
    async remove(req, res) {
      await service.remove(req.validated.params.id);
      res.status(204).end();
    },
    async addAlias(req, res) {
      res.status(201).json(await service.addAlias(req.validated.params.id, req.body.alias));
    },
    async removeAlias(req, res) {
      const { id, aliasId } = req.validated.params;
      await service.removeAlias(id, aliasId);
      res.status(204).end();
    },
  };
}
