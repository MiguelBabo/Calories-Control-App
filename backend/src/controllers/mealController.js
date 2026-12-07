export function createMealController(mealParserService) {
  return {
    async parse(req, res) {
      res.json(await mealParserService.parse(req.body.text, { userId: req.user.id }));
    },
  };
}
