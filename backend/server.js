const express = require('express');
const oracledb = require('oracledb');
const path = require('path');

const app = express();
app.use(express.json());

// CORS — allows browser fetch to work whether opened via Express or directly as a file
app.use((req, res, next) => {
  res.header('Access-Control-Allow-Origin', '*');
  res.header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.header('Access-Control-Allow-Headers', 'Content-Type');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

const dbConfig = {
  user: "SYSTEM",
  password: "alfykichu",
  connectString: "localhost:1521/XEPDB1"
};

let pool;

async function init() {
  try {
    pool = await oracledb.createPool(dbConfig);
    console.log('Connected to Oracle Database');
  } catch (err) {
    console.error('Oracle connection failed:', err.message);
  }
}
init();

// FIX 1: Separate execute functions for reads vs writes
// Reads: use OUT_FORMAT_OBJECT and return rows
// Writes: commit after every change, return rowsAffected
async function executeRead(sql, binds = [], routeName) {
  let connection;
  try {
    // FIX 8: Guard against pool not being ready
    if (!pool) throw new Error('Database pool not initialized yet');
    connection = await pool.getConnection();
    console.log(`[READ] ${routeName}: ${sql.substring(0, 80)}...`);
    const result = await connection.execute(sql, binds, { outFormat: oracledb.OUT_FORMAT_OBJECT });
    console.log(`[READ] ${routeName} - ${result.rows.length} rows returned`);
    return result.rows;
  } catch (err) {
    console.error(`[READ ERROR] ${routeName}: ${err.message}`);
    throw err;
  } finally {
    if (connection) try { await connection.close(); } catch {}
  }
}

async function executeWrite(sql, binds = [], routeName) {
  let connection;
  try {
    // FIX 8: Guard against pool not being ready
    if (!pool) throw new Error('Database pool not initialized yet');
    connection = await pool.getConnection();
    console.log(`[WRITE] ${routeName}: ${sql.substring(0, 80)}...`);
    // FIX 5: No outFormat on writes
    const result = await connection.execute(sql, binds);
    // FIX 1: Commit after every write - Oracle does NOT auto-commit
    await connection.commit();
    console.log(`[WRITE] ${routeName} - ${result.rowsAffected} rows affected`);
    return result.rowsAffected;
  } catch (err) {
    console.error(`[WRITE ERROR] ${routeName}: ${err.message}`);
    throw err;
  } finally {
    if (connection) try { await connection.close(); } catch {}
  }
}

// FIX 4: Use path.join relative to __dirname instead of hardcoded absolute path
app.use(express.static(path.join(__dirname, '../frontend')));

app.get('/', (req, res) => {
  res.sendFile(path.join(__dirname, '../frontend/index.html'));
});

// ─── GET ROUTES ──────────────────────────────────────────────────────────────

app.get('/api/players', async (req, res) => {
  try {
    const rows = await executeRead(`
      SELECT p.PLAYER_ID, p.NAME, p.AGE, c.NAME AS NATIONALITY, pos.NAME AS POSITION, cl.NAME AS CLUB
      FROM Players p
      JOIN Countries c ON p.Country_ID = c.Country_ID
      LEFT JOIN Positions pos ON p.Position_ID = pos.Position_ID
      LEFT JOIN Clubs cl ON p.Club_ID = cl.Club_ID
      ORDER BY p.Player_ID
    `, [], 'GET /players');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/leagues', async (req, res) => {
  try {
    const rows = await executeRead(`
      SELECT l.LEAGUE_ID, l.NAME, c.NAME AS COUNTRY, s.SEASON_CODE
      FROM Leagues l
      JOIN Countries c ON l.Country_ID = c.Country_ID
      JOIN Seasons s ON l.Season_ID = s.Season_ID
      ORDER BY l.League_ID
    `, [], 'GET /leagues');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/top-scorers', async (req, res) => {
  try {
    const rows = await executeRead(`
      SELECT p.NAME AS PLAYER, cl.NAME AS CLUB, ps.GOALS, ps.ASSISTS, s.SEASON_CODE
      FROM PlayerStats ps
      JOIN Players p ON ps.Player_ID = p.Player_ID
      JOIN Clubs cl ON p.Club_ID = cl.Club_ID
      JOIN Seasons s ON ps.Season_ID = s.Season_ID
      ORDER BY ps.Goals DESC
      FETCH FIRST 10 ROWS ONLY
    `, [], 'GET /top-scorers');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/countries', async (req, res) => {
  try {
    const rows = await executeRead(
      `SELECT COUNTRY_ID, NAME FROM Countries ORDER BY Country_ID`,
      [], 'GET /countries'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/seasons', async (req, res) => {
  try {
    const rows = await executeRead(
      `SELECT SEASON_ID, SEASON_CODE FROM Seasons ORDER BY Season_ID`,
      [], 'GET /seasons'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// FIX 6: Use consistent uppercase column names so frontend ID detection works
app.get('/api/clubs', async (req, res) => {
  try {
    const rows = await executeRead(`
      SELECT c.CLUB_ID, c.NAME, l.NAME AS LEAGUE
      FROM Clubs c
      LEFT JOIN Leagues l ON c.League_ID = l.League_ID
      ORDER BY c.Club_ID
    `, [], 'GET /clubs');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.get('/api/positions', async (req, res) => {
  try {
    const rows = await executeRead(
      `SELECT POSITION_ID, NAME FROM Positions ORDER BY Position_ID`,
      [], 'GET /positions'
    );
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── POST ROUTES ─────────────────────────────────────────────────────────────

app.post('/api/players', async (req, res) => {
  const { name, country_id, position_id, club_id, age } = req.body;
  if (!name || !country_id) {
    return res.status(400).json({ error: 'Name and Country ID are required' });
  }
  try {
    await executeWrite(`
      INSERT INTO Players (NAME, COUNTRY_ID, POSITION_ID, CLUB_ID, AGE)
      VALUES (:name, :country_id, :position_id, :club_id, :age)
    `, {
      name,
      country_id: Number(country_id),
      // Use explicit type for nullable NUMBER binds — avoids NJS-012 on some oracledb versions
      position_id: { val: position_id ? Number(position_id) : null, type: oracledb.NUMBER },
      club_id:     { val: club_id     ? Number(club_id)     : null, type: oracledb.NUMBER },
      age:         { val: age         ? Number(age)         : null, type: oracledb.NUMBER }
    }, 'POST /players');
    res.status(201).json({ message: 'Player added' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/countries', async (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required' });
  try {
    await executeWrite(`INSERT INTO Countries (NAME) VALUES (:name)`, { name }, 'POST /countries');
    res.status(201).json({ message: 'Country added' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/seasons', async (req, res) => {
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'Code required' });
  try {
    await executeWrite(`INSERT INTO Seasons (SEASON_CODE) VALUES (:code)`, { code }, 'POST /seasons');
    res.status(201).json({ message: 'Season added' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/leagues', async (req, res) => {
  const { name, country_id, season_id, teams } = req.body;
  if (!name || !country_id || !season_id) {
    return res.status(400).json({ error: 'Name, Country ID, and Season ID required' });
  }
  try {
    await executeWrite(`
      INSERT INTO Leagues (NAME, COUNTRY_ID, SEASON_ID, TEAMS_IN_LEAGUE)
      VALUES (:name, :country_id, :season_id, :teams)
    `, {
      name,
      country_id: Number(country_id),
      season_id: Number(season_id),
      teams: teams ? Number(teams) : null
    }, 'POST /leagues');
    res.status(201).json({ message: 'League added' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/clubs', async (req, res) => {
  const { name, league_id } = req.body;
  if (!name || !league_id) return res.status(400).json({ error: 'Name and League ID required' });
  try {
    await executeWrite(`
      INSERT INTO Clubs (NAME, LEAGUE_ID)
      VALUES (:name, :league_id)
    `, { name, league_id: Number(league_id) }, 'POST /clubs');
    res.status(201).json({ message: 'Club added' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/positions', async (req, res) => {
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required' });
  try {
    await executeWrite(`INSERT INTO Positions (NAME) VALUES (:name)`, { name }, 'POST /positions');
    res.status(201).json({ message: 'Position added' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── PUT ROUTES ───────────────────────────────────────────────────────────────

app.put('/api/players/:id', async (req, res) => {
  const { id } = req.params;
  const { name, country_id, position_id, club_id, age } = req.body;
  const binds = {};
  const sets = [];
  if (name)        { sets.push('NAME = :name');             binds.name = name; }
  if (country_id)  { sets.push('COUNTRY_ID = :country_id'); binds.country_id = Number(country_id); }
  if (position_id) { sets.push('POSITION_ID = :position_id'); binds.position_id = Number(position_id); }
  if (club_id)     { sets.push('CLUB_ID = :club_id');       binds.club_id = Number(club_id); }
  if (age)         { sets.push('AGE = :age');               binds.age = Number(age); }
  if (sets.length === 0) return res.status(400).json({ error: 'No fields to update' });
  binds.id = Number(id);
  try {
    await executeWrite(`UPDATE Players SET ${sets.join(', ')} WHERE PLAYER_ID = :id`, binds, 'PUT /players');
    res.json({ message: 'Updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/countries/:id', async (req, res) => {
  const { id } = req.params;
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'No name to update' });
  try {
    await executeWrite(
      `UPDATE Countries SET NAME = :name WHERE COUNTRY_ID = :id`,
      { name, id: Number(id) }, 'PUT /countries'
    );
    res.json({ message: 'Updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/seasons/:id', async (req, res) => {
  const { id } = req.params;
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'No code to update' });
  try {
    await executeWrite(
      `UPDATE Seasons SET SEASON_CODE = :code WHERE SEASON_ID = :id`,
      { code, id: Number(id) }, 'PUT /seasons'
    );
    res.json({ message: 'Updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/leagues/:id', async (req, res) => {
  const { id } = req.params;
  const { name, country_id, season_id, teams } = req.body;
  const binds = {};
  const sets = [];
  if (name)      { sets.push('NAME = :name');                   binds.name = name; }
  if (country_id){ sets.push('COUNTRY_ID = :country_id');       binds.country_id = Number(country_id); }
  if (season_id) { sets.push('SEASON_ID = :season_id');         binds.season_id = Number(season_id); }
  if (teams)     { sets.push('TEAMS_IN_LEAGUE = :teams');       binds.teams = Number(teams); }
  if (sets.length === 0) return res.status(400).json({ error: 'No fields to update' });
  binds.id = Number(id);
  try {
    await executeWrite(`UPDATE Leagues SET ${sets.join(', ')} WHERE LEAGUE_ID = :id`, binds, 'PUT /leagues');
    res.json({ message: 'Updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/clubs/:id', async (req, res) => {
  const { id } = req.params;
  const { name, league_id } = req.body;
  const binds = {};
  const sets = [];
  if (name)      { sets.push('NAME = :name');             binds.name = name; }
  if (league_id) { sets.push('LEAGUE_ID = :league_id');   binds.league_id = Number(league_id); }
  if (sets.length === 0) return res.status(400).json({ error: 'No fields to update' });
  binds.id = Number(id);
  try {
    await executeWrite(`UPDATE Clubs SET ${sets.join(', ')} WHERE CLUB_ID = :id`, binds, 'PUT /clubs');
    res.json({ message: 'Updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/positions/:id', async (req, res) => {
  const { id } = req.params;
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'No name to update' });
  try {
    await executeWrite(
      `UPDATE Positions SET NAME = :name WHERE POSITION_ID = :id`,
      { name, id: Number(id) }, 'PUT /positions'
    );
    res.json({ message: 'Updated' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── DELETE ROUTES (FIX 2: These were completely missing) ────────────────────

app.delete('/api/players/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const affected = await executeWrite(
      `DELETE FROM Players WHERE PLAYER_ID = :id`,
      { id: Number(id) }, 'DELETE /players'
    );
    if (affected === 0) return res.status(404).json({ error: 'Player not found' });
    res.json({ message: 'Player deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/countries/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const affected = await executeWrite(
      `DELETE FROM Countries WHERE COUNTRY_ID = :id`,
      { id: Number(id) }, 'DELETE /countries'
    );
    if (affected === 0) return res.status(404).json({ error: 'Country not found' });
    res.json({ message: 'Country deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/seasons/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const affected = await executeWrite(
      `DELETE FROM Seasons WHERE SEASON_ID = :id`,
      { id: Number(id) }, 'DELETE /seasons'
    );
    if (affected === 0) return res.status(404).json({ error: 'Season not found' });
    res.json({ message: 'Season deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/leagues/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const affected = await executeWrite(
      `DELETE FROM Leagues WHERE LEAGUE_ID = :id`,
      { id: Number(id) }, 'DELETE /leagues'
    );
    if (affected === 0) return res.status(404).json({ error: 'League not found' });
    res.json({ message: 'League deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/clubs/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const affected = await executeWrite(
      `DELETE FROM Clubs WHERE CLUB_ID = :id`,
      { id: Number(id) }, 'DELETE /clubs'
    );
    if (affected === 0) return res.status(404).json({ error: 'Club not found' });
    res.json({ message: 'Club deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/positions/:id', async (req, res) => {
  const { id } = req.params;
  try {
    const affected = await executeWrite(
      `DELETE FROM Positions WHERE POSITION_ID = :id`,
      { id: Number(id) }, 'DELETE /positions'
    );
    if (affected === 0) return res.status(404).json({ error: 'Position not found' });
    res.json({ message: 'Position deleted' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ─── START ────────────────────────────────────────────────────────────────────

const PORT = 4000;
app.listen(PORT, () => {
  console.log(`Server running → http://localhost:${PORT}`);
});