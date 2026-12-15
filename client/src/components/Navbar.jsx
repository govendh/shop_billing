import { NavLink } from 'react-router-dom';
import { useCurrentUser } from '../context/UserContext';

const NAV_ITEMS = [
  { to: '/products', label: 'Products' },
  { to: '/new-bill', label: 'New Bill' },
  { to: '/bills', label: 'Bills' },
  { to: '/activity', label: 'Activity' },
];

export function Navbar() {
  const { currentUser, clearUser } = useCurrentUser();

  return (
    <>
      <header className="topbar no-print">
        <div className="topbar-left">
          <span className="brand-mark" aria-hidden="true">
            HS
          </span>
          <div>
            <div className="brand-title">Hardware Shop</div>
            <div className="brand-subtitle">Counter Billing &amp; Inventory</div>
          </div>
        </div>

        {currentUser && (
          <div className="topbar-user">
            <div className="user-chip" title={`Signed in as ${currentUser.name} (${currentUser.userId})`}>
              <span className="user-chip-avatar" aria-hidden="true">
                {currentUser.name.slice(0, 1).toUpperCase()}
              </span>
              <span className="user-chip-name">{currentUser.name}</span>
              <span className="user-chip-id">{currentUser.userId}</span>
            </div>
            <button
              type="button"
              className="btn btn-sm btn-ghost-light"
              onClick={clearUser}
            >
              Switch user
            </button>
          </div>
        )}
      </header>

      <aside className="sidebar no-print" aria-label="Main navigation">
        <nav className="sidebar-nav">
          {NAV_ITEMS.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
            >
              {item.label}
            </NavLink>
          ))}
        </nav>
      </aside>
    </>
  );
}
