const express = require('express');
const { authRequired } = require('../../middlewares/auth');
const { AppError } = require('../../lib/errors');
const venueRepo = require('./repository');

const router = express.Router();

router.use(authRequired);

/** 场地列表 */
router.get('/', async (req, res, next) => {
  try {
    const rows = await venueRepo.listVenues({
      building: req.query.building,
      venueType: req.query.venue_type,
      capacityMin: req.query.capacity_min,
    });
    res.json({
      data: {
        items: rows.map((r) => ({
          id: r.id,
          code: r.code,
          name: r.name,
          building: r.building,
          venue_type: r.venueType,
          capacity: r.capacity,
          equipment: r.equipment,
          images: r.images,
        })),
        total: rows.length,
      },
      request_id: req.id,
    });
  } catch (err) {
    next(err);
  }
});

/** 场地详情 */
router.get('/:id', async (req, res, next) => {
  try {
    const venue = await venueRepo.findVenue(Number(req.params.id));
    if (!venue) throw AppError.notFound('场地');
    res.json({
      data: {
        id: venue.id,
        code: venue.code,
        name: venue.name,
        building: venue.building,
        venue_type: venue.venueType,
        capacity: venue.capacity,
        equipment: venue.equipment,
        images: venue.images,
        open_hour: venue.openHour,
        close_hour: venue.closeHour,
        status: venue.status,
      },
      request_id: req.id,
    });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
