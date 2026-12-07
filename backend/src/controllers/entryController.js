export function createEntryController(entryService) {
  return {
    async create(req, res) {
      res.status(201).json(await entryService.create(req.user.id, req.body));
    },

    async day(req, res) {
      res.json(await entryService.getDay(req.user.id, req.validated.query.date));
    },

    async update(req, res) {
      res.json(await entryService.update(req.user.id, req.validated.params.id, req.body));
    },

    async retry(req, res) {
      res.json(await entryService.retry(req.user.id, req.validated.params.id));
    },

    async remove(req, res) {
      res.json(await entryService.remove(req.user.id, req.validated.params.id));
    },
  };
}
