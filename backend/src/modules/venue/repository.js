const { getPool } = require('../../db/pool');

async function listVenues({ building, venueType, capacityMin } = {}) {
  const where = ["status = 'ACTIVE'"];
  const params = [];
  if (building) {
    where.push('building = ?');
    params.push(building);
  }
  if (venueType) {
    where.push('venue_type = ?');
    params.push(venueType);
  }
  if (capacityMin) {
    where.push('capacity >= ?');
    params.push(Number(capacityMin));
  }
  const [rows] = await getPool().query(
    `SELECT id, code, name, building, venue_type AS venueType, capacity, equipment, images,
            open_hour AS openHour, close_hour AS closeHour
       FROM resources WHERE ${where.join(' AND ')} ORDER BY building, code`,
    params,
  );
  return rows;
}

async function findVenue(id) {
  const [rows] = await getPool().query(
    `SELECT id, code, name, building, venue_type AS venueType, capacity, equipment, images,
            open_hour AS openHour, close_hour AS closeHour, status
       FROM resources WHERE id = ? LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

module.exports = { listVenues, findVenue };
