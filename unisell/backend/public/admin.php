<?php

declare(strict_types=1);

/**
 * Server-rendered admin page (Weeks 13-17).
 *
 * Demonstrates PHP syntax, functions, control structures, forms, MySQL CRUD,
 * sessions, CSRF protection, and a persistent-login cookie. It uses the same
 * repositories and design-pattern classes as the JSON API.
 */

require_once __DIR__ . '/../bootstrap.php';

use UniSell\Core\Csrf;
use UniSell\Core\Database;
use UniSell\Core\HttpException;
use UniSell\Core\RememberMe;
use UniSell\Core\Validator;
use UniSell\Support\Container;

$container = new Container();

if (empty($_SESSION['user_id'])) {
    RememberMe::restore($container->users, $container->rememberTokens);
}

$user = isset($_SESSION['user_id'])
    ? $container->users->find((int) $_SESSION['user_id'])
    : null;

/** Escape output. */
function h(mixed $value): string
{
    return htmlspecialchars((string) $value, ENT_QUOTES, 'UTF-8');
}

/** Redirect and stop. */
function redirect(string $url): never
{
    header('Location: ' . $url);
    exit;
}

/** Store a one-request flash message. */
function flash(string $type, string $message): void
{
    $_SESSION['flash'] = ['type' => $type, 'message' => $message];
}

/** Read and clear the flash message. */
function take_flash(): ?array
{
    $flash = $_SESSION['flash'] ?? null;
    unset($_SESSION['flash']);
    return is_array($flash) ? $flash : null;
}

if (isset($_GET['logout'])) {
    RememberMe::clear($container->rememberTokens);
    $_SESSION = [];
    session_destroy();
    redirect('admin.php');
}

// ---------------------------------------------------------------------------
// Login (POST)
// ---------------------------------------------------------------------------
if ($user === null && ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST' && ($_POST['action'] ?? '') === 'login') {
    try {
        Csrf::validate($_POST['_csrf'] ?? null);
        $record = $container->users->findRecordByEmail((string) ($_POST['email'] ?? ''));
        if ($record === null || !$container->users->verifyPassword($record, (string) ($_POST['password'] ?? ''))) {
            throw new HttpException(401, 'Email or password is incorrect.');
        }

        session_regenerate_id(true);
        $_SESSION['user_id'] = (int) $record['id'];

        if (!empty($_POST['remember'])) {
            RememberMe::issue((int) $record['id'], $container->rememberTokens);
        }

        flash('success', 'Welcome back, ' . $record['name'] . '.');
        redirect('admin.php');
    } catch (HttpException $exception) {
        flash('error', $exception->getMessage());
        redirect('admin.php');
    }
}

// ---------------------------------------------------------------------------
// Listing CRUD actions (POST)
// ---------------------------------------------------------------------------
if ($user !== null && ($_SERVER['REQUEST_METHOD'] ?? 'GET') === 'POST') {
    $action = (string) ($_POST['action'] ?? '');

    if (in_array($action, ['create', 'update', 'delete', 'sold'], true)) {
        try {
            Csrf::validate($_POST['_csrf'] ?? null);

            $id = (int) ($_POST['id'] ?? 0);

            if ($action === 'delete') {
                $listing = $container->listings->find($id);
                if ($listing === null) {
                    throw new HttpException(404, 'Listing not found.');
                }
                $container->listings->delete($id);
                flash('success', 'Listing #' . $id . ' deleted.');
                redirect('admin.php');
            }

            if ($action === 'sold') {
                $listing = $container->listings->find($id);
                if ($listing === null) {
                    throw new HttpException(404, 'Listing not found.');
                }
                $container->listings->update($id, [
                    'status' => 'sold',
                    'soldAt' => gmdate('Y-m-d H:i:s'),
                ]);
                flash('success', 'Listing #' . $id . ' marked as sold.');
                redirect('admin.php');
            }

            $payload = [
                'title' => trim((string) ($_POST['title'] ?? '')),
                'description' => trim((string) ($_POST['description'] ?? '')),
                'price' => (float) ($_POST['price'] ?? 0),
                'category' => (string) ($_POST['category'] ?? ''),
                'condition' => (string) ($_POST['condition'] ?? 'Used'),
                'meetupSpot' => trim((string) ($_POST['meetupSpot'] ?? '')),
                'image' => trim((string) ($_POST['image'] ?? '')) ?: null,
            ];

            Validator::validateOrFail($payload, [
                'title' => 'required|min:3|max:200',
                'description' => 'required|min:10',
                'price' => 'required|numeric',
                'category' => 'required',
                'condition' => 'required|in:New,Used',
                'meetupSpot' => 'required|max:100',
            ]);

            if ($action === 'create') {
                $payload += [
                    'sellerId' => (int) $user['id'],
                    'sellerName' => $user['name'],
                    'sellerCourse' => $user['course'],
                    'sellerYearLevel' => $user['yearLevel'],
                    'status' => 'available',
                ];
                $created = $container->listings->create($payload);
                flash('success', 'Created listing #' . $created['id'] . '.');
            } else {
                $container->listings->update($id, $payload);
                flash('success', 'Updated listing #' . $id . '.');
            }

            redirect('admin.php');
        } catch (HttpException $exception) {
            flash('error', $exception->getMessage());
            redirect('admin.php');
        }
    }
}

$editing = null;
if ($user !== null && isset($_GET['edit'])) {
    $editing = $container->listings->find((int) $_GET['edit']);
}

$flash = take_flash();
$categories = $user === null ? [] : $container->categories->all();
$listings = $user === null ? [] : $container->listings->all([], 0, 0, 'newest');

$stats = ['users' => 0, 'listings' => 0, 'reservations' => 0, 'reviews' => 0];
if ($user !== null) {
    $pdo = Database::connection();
    foreach (array_keys($stats) as $table) {
        $stats[$table] = (int) $pdo->query('SELECT COUNT(*) FROM `' . $table . '`')->fetchColumn();
    }
}

?>
<!doctype html>
<html lang="en">
<head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>UniSell Admin · PHP + MySQL</title>
    <style>
        :root { --ink:#102a2a; --teal:#0f766e; --mint:#dff5ef; --amber:#f59e0b; --line:#d7e5e1; --bg:#f4faf8; }
        * { box-sizing: border-box; }
        body { margin:0; font-family: system-ui, -apple-system, Segoe UI, Roboto, sans-serif; background:var(--bg); color:var(--ink); }
        header { background:var(--teal); color:#fff; padding:18px 28px; display:flex; align-items:center; justify-content:space-between; gap:16px; }
        header strong { font-size:20px; letter-spacing:.2px; }
        header span { opacity:.85; font-size:14px; }
        main { max-width:1100px; margin:28px auto; padding:0 20px 60px; }
        .grid { display:grid; grid-template-columns:repeat(4, minmax(0,1fr)); gap:14px; margin-bottom:22px; }
        .card { background:#fff; border:1px solid var(--line); border-radius:14px; padding:16px; }
        .card b { display:block; font-size:26px; }
        .card small { color:#557; }
        .panel { background:#fff; border:1px solid var(--line); border-radius:16px; padding:20px; margin-bottom:22px; }
        .panel h2 { margin:0 0 14px; font-size:18px; }
        label { display:block; font-size:13px; font-weight:600; margin:10px 0 5px; }
        input, textarea, select { width:100%; padding:10px 12px; border:1px solid var(--line); border-radius:9px; font:inherit; background:#fff; }
        textarea { min-height:80px; resize:vertical; }
        .row { display:grid; grid-template-columns:1fr 1fr; gap:14px; }
        button { cursor:pointer; border:0; border-radius:9px; padding:10px 14px; font:inherit; font-weight:600; }
        .primary { background:var(--teal); color:#fff; }
        .ghost { background:var(--mint); color:var(--teal); }
        .danger { background:#fee2e2; color:#b91c1c; }
        .warn { background:#fef3c7; color:#92400e; }
        table { width:100%; border-collapse:collapse; font-size:14px; }
        th, td { text-align:left; padding:10px 8px; border-bottom:1px solid var(--line); vertical-align:top; }
        th { color:#557; font-size:12px; text-transform:uppercase; letter-spacing:.06em; }
        .actions { display:flex; gap:6px; flex-wrap:wrap; }
        .actions form { display:inline; }
        .badge { display:inline-block; padding:3px 8px; border-radius:999px; background:var(--mint); color:var(--teal); font-size:12px; font-weight:600; }
        .flash { padding:12px 14px; border-radius:10px; margin-bottom:16px; }
        .flash.success { background:#dcfce7; color:#166534; }
        .flash.error { background:#fee2e2; color:#991b1b; }
        .login { max-width:420px; margin:60px auto; }
        .muted { color:#557; font-size:13px; }
        @media (max-width:760px) { .grid { grid-template-columns:1fr 1fr; } .row { grid-template-columns:1fr; } }
    </style>
</head>
<body>
<header>
    <div>
        <strong>UniSell Admin</strong><br>
        <span>PHP · MySQL · Sessions · CRUD</span>
    </div>
    <?php if ($user !== null): ?>
        <div>
            <span><?= h($user['name']) ?> · <?= h($user['email']) ?></span>
            <a href="admin.php?logout=1" style="color:#fff;margin-left:14px;">Log out</a>
        </div>
    <?php endif; ?>
</header>
<main>
<?php if ($flash !== null): ?>
    <div class="flash <?= h($flash['type']) ?>"><?= h($flash['message']) ?></div>
<?php endif; ?>

<?php if ($user === null): ?>
    <section class="panel login">
        <h2>Sign in to the admin demo</h2>
        <p class="muted">Demo account: <b>mika.santos@dorsu.edu.ph</b> / <b>unisell123</b></p>
        <form method="post" action="admin.php">
            <?= Csrf::field() ?>
            <input type="hidden" name="action" value="login">
            <label for="email">DOrSU email</label>
            <input id="email" name="email" type="email" required value="mika.santos@dorsu.edu.ph">
            <label for="password">Password</label>
            <input id="password" name="password" type="password" required value="unisell123">
            <label style="display:flex;gap:8px;align-items:center;margin-top:14px;">
                <input type="checkbox" name="remember" value="1" style="width:auto;"> Keep me signed in (cookie)
            </label>
            <button class="primary" style="margin-top:16px;width:100%;">Sign in</button>
        </form>
    </section>
<?php else: ?>
    <section class="grid">
        <?php foreach ($stats as $label => $value): ?>
            <div class="card"><b><?= h($value) ?></b><small><?= h(ucfirst($label)) ?></small></div>
        <?php endforeach; ?>
    </section>

    <section class="panel">
        <h2><?= $editing === null ? 'Add a listing' : 'Edit listing #' . h($editing['id']) ?></h2>
        <form method="post" action="admin.php">
            <?= Csrf::field() ?>
            <input type="hidden" name="action" value="<?= $editing === null ? 'create' : 'update' ?>">
            <?php if ($editing !== null): ?>
                <input type="hidden" name="id" value="<?= h($editing['id']) ?>">
            <?php endif; ?>

            <label for="title">Title</label>
            <input id="title" name="title" required maxlength="200" value="<?= h($editing['title'] ?? '') ?>">

            <label for="description">Description</label>
            <textarea id="description" name="description" required><?= h($editing['description'] ?? '') ?></textarea>

            <div class="row">
                <div>
                    <label for="price">Price (₱)</label>
                    <input id="price" name="price" type="number" min="0" step="0.01" required value="<?= h($editing['price'] ?? '') ?>">
                </div>
                <div>
                    <label for="meetupSpot">Meetup spot</label>
                    <input id="meetupSpot" name="meetupSpot" required maxlength="100" value="<?= h($editing['meetupSpot'] ?? '') ?>">
                </div>
            </div>

            <div class="row">
                <div>
                    <label for="category">Category</label>
                    <select id="category" name="category" required>
                        <?php foreach ($categories as $category): ?>
                            <option value="<?= h($category['name']) ?>" <?= ($editing['category'] ?? '') === $category['name'] ? 'selected' : '' ?>>
                                <?= h($category['name']) ?>
                            </option>
                        <?php endforeach; ?>
                    </select>
                </div>
                <div>
                    <label for="condition">Condition</label>
                    <select id="condition" name="condition" required>
                        <?php foreach (['New', 'Used'] as $condition): ?>
                            <option value="<?= h($condition) ?>" <?= ($editing['condition'] ?? 'Used') === $condition ? 'selected' : '' ?>>
                                <?= h($condition) ?>
                            </option>
                        <?php endforeach; ?>
                    </select>
                </div>
            </div>

            <label for="image">Image path or data URI (optional)</label>
            <input id="image" name="image" value="<?= h($editing['image'] ?? '') ?>">

            <div class="actions" style="margin-top:16px;">
                <button class="primary" type="submit"><?= $editing === null ? 'Create listing' : 'Save changes' ?></button>
                <?php if ($editing !== null): ?>
                    <a class="ghost" href="admin.php" style="padding:10px 14px;border-radius:9px;text-decoration:none;font-weight:600;">Cancel</a>
                <?php endif; ?>
            </div>
        </form>
    </section>

    <section class="panel">
        <h2>Listings (<?= h(count($listings)) ?>)</h2>
        <table>
            <thead>
            <tr><th>ID</th><th>Item</th><th>Category</th><th>Price</th><th>Status</th><th>Seller</th><th>Actions</th></tr>
            </thead>
            <tbody>
            <?php foreach ($listings as $listing): ?>
                <tr>
                    <td>#<?= h($listing['id']) ?></td>
                    <td><b><?= h($listing['title']) ?></b><br><small class="muted"><?= h($listing['meetupSpot']) ?></small></td>
                    <td><?= h($listing['category']) ?></td>
                    <td>₱<?= number_format((float) $listing['price'], 2) ?></td>
                    <td><span class="badge"><?= h($listing['status']) ?></span></td>
                    <td><?= h($listing['sellerName']) ?></td>
                    <td>
                        <div class="actions">
                            <a class="ghost" href="admin.php?edit=<?= h($listing['id']) ?>" style="padding:7px 10px;border-radius:8px;text-decoration:none;font-weight:600;">Edit</a>
                            <?php if ($listing['status'] !== 'sold'): ?>
                                <form method="post" action="admin.php" onsubmit="return confirm('Mark this listing as sold?');">
                                    <?= Csrf::field() ?>
                                    <input type="hidden" name="action" value="sold">
                                    <input type="hidden" name="id" value="<?= h($listing['id']) ?>">
                                    <button class="warn" type="submit">Sold</button>
                                </form>
                            <?php endif; ?>
                            <form method="post" action="admin.php" onsubmit="return confirm('Delete this listing?');">
                                <?= Csrf::field() ?>
                                <input type="hidden" name="action" value="delete">
                                <input type="hidden" name="id" value="<?= h($listing['id']) ?>">
                                <button class="danger" type="submit">Delete</button>
                            </form>
                        </div>
                    </td>
                </tr>
            <?php endforeach; ?>
            <?php if ($listings === []): ?>
                <tr><td colspan="7" class="muted">No listings yet. Create one above.</td></tr>
            <?php endif; ?>
            </tbody>
        </table>
    </section>
<?php endif; ?>
</main>
</body>
</html>
