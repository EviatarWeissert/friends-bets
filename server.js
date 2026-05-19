const express = require('express');
const session = require('express-session');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = path.join(__dirname, 'data.json');

app.use(express.urlencoded({ extended: true }));
app.use(express.json());
app.use(session({ secret: 'friends-points-secret', resave: false, saveUninitialized: false }));
app.use(express.static(path.join(__dirname, 'public')));

function defaultData() {
  return {
    nextUserId: 2,
    nextBetId: 1,
    nextWagerId: 1,
    users: [
      { id: 1, username: 'admin', password: 'admin123', points: 1000, is_admin: 1, last_bonus_date: null }
    ],
    bets: [],
    wagers: []
  };
}

function normalizeBet(bet) {
  if (Array.isArray(bet.options)) return bet;
  if (bet.option_a && bet.option_b) {
    bet.options = [
      { id: 'A', name: bet.option_a, odds: Number(bet.odds_a) },
      { id: 'B', name: bet.option_b, odds: Number(bet.odds_b) }
    ];
  }
  return bet;
}

function loadData() {
  if (!fs.existsSync(DATA_FILE)) {
    const data = defaultData();
    saveData(data);
    return data;
  }
  try {
    const data = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    data.bets = (data.bets || []).map(normalizeBet);
    data.wagers = data.wagers || [];
    data.users = data.users || [];
    return data;
  } catch (err) {
    console.error('Could not read data.json, creating a fresh file:', err.message);
    const data = defaultData();
    saveData(data);
    return data;
  }
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function publicUser(user) {
  if (!user) return null;
  return {
    id: user.id,
    username: user.username,
    points: user.points,
    is_admin: user.is_admin,
    last_bonus_date: user.last_bonus_date
  };
}

function requireLogin(req, res, next) {
  if (!req.session.userId) return res.redirect('/login.html');
  next();
}

function currentUser(req, data = loadData()) {
  if (!req.session.userId) return null;
  return data.users.find(u => u.id === req.session.userId) || null;
}

function requireAdmin(req, res, next) {
  const data = loadData();
  const user = currentUser(req, data);
  if (!user || !user.is_admin) return res.status(403).send('רק מנהל יכול להיכנס לכאן');
  next();
}

app.get('/', requireLogin, (req, res) => res.sendFile(path.join(__dirname, 'public', 'index.html')));
app.get('/admin', requireLogin, requireAdmin, (req, res) => res.sendFile(path.join(__dirname, 'public', 'admin.html')));

app.post('/api/register', (req, res) => {
  const { username, password } = req.body;
  const cleanUsername = String(username || '').trim();
  const cleanPassword = String(password || '');
  if (!cleanUsername || !cleanPassword) return res.status(400).json({ error: 'חסר שם משתמש או סיסמה' });

  const data = loadData();
  if (data.users.some(u => u.username.toLowerCase() === cleanUsername.toLowerCase())) {
    return res.status(400).json({ error: 'שם המשתמש כבר קיים' });
  }

  data.users.push({
    id: data.nextUserId++,
    username: cleanUsername,
    password: cleanPassword,
    points: 1000,
    is_admin: 0,
    last_bonus_date: null
  });
  saveData(data);
  res.json({ ok: true });
});

app.post('/api/login', (req, res) => {
  const { username, password } = req.body;
  const data = loadData();
  const user = data.users.find(u => u.username === username && u.password === password);
  if (!user) return res.status(401).json({ error: 'שם משתמש או סיסמה לא נכונים' });
  req.session.userId = user.id;
  res.json({ ok: true, is_admin: !!user.is_admin });
});

app.post('/api/logout', (req, res) => req.session.destroy(() => res.json({ ok: true })));

app.get('/api/me', requireLogin, (req, res) => {
  const data = loadData();
  res.json(publicUser(currentUser(req, data)));
});

app.post('/api/daily-bonus', requireLogin, (req, res) => {
  const data = loadData();
  const user = currentUser(req, data);
  const today = new Date().toISOString().slice(0, 10);
  if (user.last_bonus_date === today) return res.status(400).json({ error: 'כבר קיבלת בונוס היום' });
  user.points += 50;
  user.last_bonus_date = today;
  saveData(data);
  res.json({ ok: true, points: user.points });
});

app.get('/api/bets', requireLogin, (req, res) => {
  const data = loadData();
  const bets = [...data.bets]
    .sort((a, b) => b.id - a.id)
    .map(bet => {
      const wager = data.wagers.find(w => w.bet_id === bet.id && w.user_id === req.session.userId);
      return {
        ...bet,
        chosen_option: wager ? wager.chosen_option : null,
        amount: wager ? wager.amount : null
      };
    });
  res.json(bets);
});

app.post('/api/wager', requireLogin, (req, res) => {
  const { betId, chosenOption, amount } = req.body;
  const betIdNum = Number(betId);
  const optionId = String(chosenOption || '');
  const points = Number(amount);

  const data = loadData();
  const bet = data.bets.find(b => b.id === betIdNum && b.status === 'open');
  const option = bet && bet.options.find(o => String(o.id) === optionId);

  if (!betIdNum || !option || !Number.isInteger(points) || points <= 0) {
    return res.status(400).json({ error: 'פרטי הימור לא תקינים' });
  }
  if (data.wagers.some(w => w.user_id === req.session.userId && w.bet_id === betIdNum)) {
    return res.status(400).json({ error: 'כבר הימרת על האירוע הזה' });
  }

  const user = currentUser(req, data);
  if (user.points < points) return res.status(400).json({ error: 'אין לך מספיק נקודות' });

  user.points -= points;
  data.wagers.push({
    id: data.nextWagerId++,
    user_id: user.id,
    bet_id: betIdNum,
    chosen_option: optionId,
    amount: points,
    settled: 0
  });
  saveData(data);
  res.json({ ok: true });
});

app.get('/api/admin/users', requireLogin, requireAdmin, (req, res) => {
  const data = loadData();
  res.json(data.users
    .map(u => ({ id: u.id, username: u.username, points: u.points, is_admin: u.is_admin }))
    .sort((a, b) => b.points - a.points));
});

app.post('/api/admin/bets', requireLogin, requireAdmin, (req, res) => {
  const { title, options } = req.body;
  const cleanTitle = String(title || '').trim();
  const cleanOptions = Array.isArray(options) ? options
    .map((opt, index) => ({
      id: String(index + 1),
      name: String(opt.name || '').trim(),
      odds: Number(opt.odds)
    }))
    .filter(opt => opt.name && opt.odds > 0) : [];

  if (!cleanTitle || cleanOptions.length < 2) {
    return res.status(400).json({ error: 'צריך כותרת ולפחות 2 אפשרויות עם יחס' });
  }

  const data = loadData();
  data.bets.push({
    id: data.nextBetId++,
    title: cleanTitle,
    options: cleanOptions,
    status: 'open',
    winning_option: null
  });
  saveData(data);
  res.json({ ok: true });
});

app.post('/api/admin/settle', requireLogin, requireAdmin, (req, res) => {
  const { betId, winningOption } = req.body;
  const betIdNum = Number(betId);
  const optionId = String(winningOption || '');

  const data = loadData();
  const bet = data.bets.find(b => b.id === betIdNum && b.status === 'open');
  const option = bet && bet.options.find(o => String(o.id) === optionId);
  if (!bet || !option) return res.status(400).json({ error: 'תוצאה לא תקינה' });

  bet.status = 'closed';
  bet.winning_option = optionId;

  for (const wager of data.wagers.filter(w => w.bet_id === betIdNum && !w.settled)) {
    if (String(wager.chosen_option) === optionId) {
      const payout = Math.floor(wager.amount * option.odds);
      const user = data.users.find(u => u.id === wager.user_id);
      if (user) user.points += payout;
    }
    wager.settled = 1;
  }

  saveData(data);
  res.json({ ok: true });
});

app.listen(PORT, () => console.log(`Friends Bets running on http://localhost:${PORT}`));
