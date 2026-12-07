export function createFoodController(foodService) {
  return {
    async search(req, res) {
      const { q, limit } = req.validated.query;
      res.json(await foodService.search(q, limit));
    },

    async get(req, res) {
      res.json({ food: await foodService.getById(req.validated.params.id) });
    },
  };
}
