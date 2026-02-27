const express = require('express');
const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const app = express();
app.use(express.json());

// Log every request
app.use((req, res, next) => {
  console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
  next();
});

// Connect to SQLite
const dbPath = path.join(__dirname, '../football.db');
const db = new sqlite3.Database(dbPath, (err) => {
  if (err) {
    console.error('DB open error:', err.message);
  } else {
    console.log('Connected to football.db');
  }
});

// ── GET Routes ─────────────────────────────────────────────────────

app.get('/api/players', (req, res) => {
  console.log('GET /api/players');
  db.all(`
    SELECT p.Player_ID, p.Name, p.Age, c.Name AS Nationality, pos.Name AS Position, cl.Name AS Club
    FROM Players p
    JOIN Countries c ON p.Country_ID = c.Country_ID
    LEFT JOIN Positions pos ON p.Position_ID = pos.Position_ID
    LEFT JOIN Clubs cl ON p.Club_ID = cl.Club_ID
    ORDER BY p.Player_ID
  `, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.get('/api/leagues', (req, res) => {
  console.log('GET /api/leagues');
  db.all(`
    SELECT l.League_ID, l.Name, c.Name AS Country, s.Season_Code, l.Teams_In_League
    FROM Leagues l
    JOIN Countries c ON l.Country_ID = c.Country_ID
    JOIN Seasons s ON l.Season_ID = s.Season_ID
    ORDER BY l.League_ID
  `, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.get('/api/top-scorers', (req, res) => {
  console.log('GET /api/top-scorers');
  db.all(`
    SELECT p.Name AS Player, cl.Name AS Club, ps.Goals, ps.Assists, s.Season_Code
    FROM PlayerStats ps
    JOIN Players p ON ps.Player_ID = p.Player_ID
    JOIN Clubs cl ON p.Club_ID = cl.Club_ID
    JOIN Seasons s ON ps.Season_ID = s.Season_ID
    ORDER BY ps.Goals DESC
    LIMIT 10
  `, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

// GET /api/countries
app.get('/api/countries', (req, res) => {
  console.log('GET /api/countries - running query');
  db.all(`SELECT Country_ID AS id, Name AS name FROM Countries ORDER BY Country_ID`, [], (err, rows) => {
    if (err) {
      console.error('Query error for countries:', err.message);
      return res.status(500).json({ error: err.message });
    }
    console.log('Countries returned rows:', rows.length, rows);
    res.json(rows);
  });
});

// GET /api/seasons
app.get('/api/seasons', (req, res) => {
  console.log('GET /api/seasons - running query');
  db.all(`SELECT Season_ID AS id, Season_Code AS name FROM Seasons ORDER BY Season_ID`, [], (err, rows) => {
    if (err) {
      console.error('Query error for seasons:', err.message);
      return res.status(500).json({ error: err.message });
    }
    console.log('Seasons returned rows:', rows.length, rows);
    res.json(rows);
  });
});

app.get('/api/clubs', (req, res) => {
  console.log('GET /api/clubs');
  db.all(`
    SELECT c.Club_ID, c.Name, l.Name AS League
    FROM Clubs c
    JOIN Leagues l ON c.League_ID = l.League_ID
    ORDER BY c.Club_ID
  `, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});

app.get('/api/positions', (req, res) => {
  console.log('GET /api/positions');
  db.all(`SELECT Position_ID AS id, Name AS name FROM Positions ORDER BY Position_ID`, [], (err, rows) => {
    if (err) return res.status(500).json({ error: err.message });
    res.json(rows);
  });
});
// ── POST Routes (Add) ──────────────────────────────────────────────

app.post('/api/players', (req, res) => {
  console.log('POST /api/players');
  const { name, country_id, position_id, club_id, age } = req.body;
  if (!name || !country_id) return res.status(400).json({ error: 'Name and Country_ID required' });

  db.run(`
    INSERT INTO Players (Name, Country_ID, Position_ID, Club_ID, Age)
    VALUES (?, ?, ?, ?, ?)
  `, [name, country_id, position_id || null, club_id || null, age || null], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID });
  });
});

app.post('/api/countries', (req, res) => {
  console.log('POST /api/countries');
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required' });

  db.run(`INSERT INTO Countries (Name) VALUES (?)`, [name], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID });
  });
});

app.post('/api/seasons', (req, res) => {
  console.log('POST /api/seasons');
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'Code required' });

  db.run(`INSERT INTO Seasons (Season_Code) VALUES (?)`, [code], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID });
  });
});

app.post('/api/leagues', (req, res) => {
  console.log('POST /api/leagues');
  const { name, country_id, season_id, teams } = req.body;
  if (!name || !country_id || !season_id) return res.status(400).json({ error: 'Required fields missing' });

  db.run(`INSERT INTO Leagues (Name, Country_ID, Season_ID, Teams_In_League) VALUES (?, ?, ?, ?)`,
    [name, country_id, season_id, teams || null], function(err) {
      if (err) return res.status(500).json({ error: err.message });
      res.status(201).json({ id: this.lastID });
    });
});

app.post('/api/clubs', (req, res) => {
  console.log('POST /api/clubs');
  const { name, league_id } = req.body;
  if (!name || !league_id) return res.status(400).json({ error: 'Required fields missing' });

  db.run(`INSERT INTO Clubs (Name, League_ID) VALUES (?, ?)`, [name, league_id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID });
  });
});

app.post('/api/positions', (req, res) => {
  console.log('POST /api/positions');
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'Name required' });

  db.run(`INSERT INTO Positions (Name) VALUES (?)`, [name], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    res.status(201).json({ id: this.lastID });
  });
});

// ── PUT Routes (Update) ────────────────────────────────────────────

app.put('/api/players/:id', (req, res) => {
  const { id } = req.params;
  const { name, country_id, position_id, club_id, age } = req.body;

  let updates = [];
  let params = [];

  if (name !== undefined) { updates.push('Name = ?'); params.push(name); }
  if (country_id !== undefined) { updates.push('Country_ID = ?'); params.push(country_id); }
  if (position_id !== undefined) { updates.push('Position_ID = ?'); params.push(position_id); }
  if (club_id !== undefined) { updates.push('Club_ID = ?'); params.push(club_id); }
  if (age !== undefined) { updates.push('Age = ?'); params.push(age); }

  if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

  params.push(id);

  db.run(`UPDATE Players SET ${updates.join(', ')} WHERE Player_ID = ?`, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Player not found' });
    res.json({ message: 'Player updated' });
  });
});

app.put('/api/countries/:id', (req, res) => {
  const { id } = req.params;
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'No name provided' });

  db.run(`UPDATE Countries SET Name = ? WHERE Country_ID = ?`, [name, id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Country not found' });
    res.json({ message: 'Country updated' });
  });
});

app.put('/api/seasons/:id', (req, res) => {
  const { id } = req.params;
  const { code } = req.body;
  if (!code) return res.status(400).json({ error: 'No code provided' });

  db.run(`UPDATE Seasons SET Season_Code = ? WHERE Season_ID = ?`, [code, id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Season not found' });
    res.json({ message: 'Season updated' });
  });
});

app.put('/api/leagues/:id', (req, res) => {
  const { id } = req.params;
  const { name, country_id, season_id, teams } = req.body;

  let updates = [];
  let params = [];

  if (name !== undefined) { updates.push('Name = ?'); params.push(name); }
  if (country_id !== undefined) { updates.push('Country_ID = ?'); params.push(country_id); }
  if (season_id !== undefined) { updates.push('Season_ID = ?'); params.push(season_id); }
  if (teams !== undefined) { updates.push('Teams_In_League = ?'); params.push(teams); }

  if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

  params.push(id);

  db.run(`UPDATE Leagues SET ${updates.join(', ')} WHERE League_ID = ?`, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'League not found' });
    res.json({ message: 'League updated' });
  });
});

app.put('/api/clubs/:id', (req, res) => {
  const { id } = req.params;
  const { name, league_id } = req.body;

  let updates = [];
  let params = [];

  if (name !== undefined) { updates.push('Name = ?'); params.push(name); }
  if (league_id !== undefined) { updates.push('League_ID = ?'); params.push(league_id); }

  if (updates.length === 0) return res.status(400).json({ error: 'No fields to update' });

  params.push(id);

  db.run(`UPDATE Clubs SET ${updates.join(', ')} WHERE Club_ID = ?`, params, function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Club not found' });
    res.json({ message: 'Club updated' });
  });
});

app.put('/api/positions/:id', (req, res) => {
  const { id } = req.params;
  const { name } = req.body;
  if (!name) return res.status(400).json({ error: 'No name provided' });

  db.run(`UPDATE Positions SET Name = ? WHERE Position_ID = ?`, [name, id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Position not found' });
    res.json({ message: 'Position updated' });
  });
});
// ── DELETE Route ──────────────────────────────────────────────────

app.delete('/api/:entity/:id', (req, res) => {
  const { entity, id } = req.params;
  console.log(`DELETE /api/${entity}/${id}`);

  let table, idColumn;
  if (entity === 'players') {
    table = 'Players';
    idColumn = 'Player_ID';
  } else if (entity === 'countries') {
    table = 'Countries';
    idColumn = 'Country_ID';
  } else if (entity === 'seasons') {
    table = 'Seasons';
    idColumn = 'Season_ID';
  } else if (entity === 'leagues') {
    table = 'Leagues';
    idColumn = 'League_ID';
  } else if (entity === 'clubs') {
    table = 'Clubs';
    idColumn = 'Club_ID';
  } else {
    return res.status(400).json({ error: 'Invalid entity' });
  }

  db.run(`DELETE FROM ${table} WHERE ${idColumn} = ?`, [id], function(err) {
    if (err) return res.status(500).json({ error: err.message });
    if (this.changes === 0) return res.status(404).json({ error: 'Record not found' });
    res.json({ message: 'Deleted' });
  });
});

// ── Serve frontend ─────────────────────────────────────────────────

app.use(express.static('C:/Users/alfre/Desktop/dbms/frontend'));

app.get('/', (req, res) => {
  const filePath = 'C:\\Users\\alfre\\Desktop\\dbms\\frontend\\index.html';
  console.log('Serving root:', filePath);
  res.sendFile(filePath, (err) => {
    if (err) {
      console.error('sendFile error:', err.message);
      res.status(404).send('Cannot find index.html');
    }
  });
});

// 404 fallback
app.use((req, res) => {
  console.log('404 - unmatched:', req.url);
  res.status(404).send('404 Not Found');
});

const PORT = 4000;
app.listen(PORT, () => {
  console.log(`Server running → http://localhost:${PORT}`);
});

process.on('SIGINT', () => {
  db.close();
  console.log('DB closed');
  process.exit(0);
});