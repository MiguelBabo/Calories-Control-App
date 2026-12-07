export function createFoodController(foodService) {
  return {
    async search(req, res) {
      const { q, limit } = req.validated.query;
      res.json(await foodService.search(q, limit));
    },

    async lookup(req, res) {
      const { query, force } = req.body;
      res.json(await foodService.lookup(query, { force, userId: req.user.id }));
    },

    async get(req, res) {
      res.json({ food: await foodService.getById(req.validated.params.id) });
    },
  };
}
