import React, { useEffect, useState, useRef } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Globe,
  Menu,
  LogIn,
  Bell,
  ChevronDown,
  LayoutDashboard,
  UserCheck,
  FileText,
  Shield,
  AlertCircle,
  LogOut,
  Activity,
  ScrollText,
  CheckCheck,
  Loader2
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAuth } from '../context/AuthContext';
import api from '../services/api';

interface HeaderProps {
  onOpenDrawer: () => void;
  onOpenLogin: () => void;
}

interface NotificationItem {
  notification_id: string;
  type: string;
  title: string;
  message: string;
  is_read: boolean;
  created_at: string;
}

export const Header: React.FC<HeaderProps> = ({ onOpenDrawer, onOpenLogin }) => {
  const { t, i18n } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const { user, logout } = useAuth();
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const [notifLoading, setNotifLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const notifRef = useRef<HTMLDivElement>(null);

  const fetchNotifications = async () => {
    if (!user) return;
    setNotifLoading(true);
    try {
      const res = await api.get('/notifications');
      setNotifications(res.data.notifications || []);
      setUnreadCount(res.data.unread_count || 0);
    } catch {
      setNotifications([]);
    } finally {
      setNotifLoading(false);
    }
  };

  useEffect(() => {
    if (!user) {
      setUnreadCount(0);
      setNotifications([]);
      return;
    }
    api
      .get('/notifications?unread=true')
      .then((res) => setUnreadCount(res.data.unread_count || 0))
      .catch(() => setUnreadCount(0));
  }, [user, location.pathname]);

  // Close dropdowns when navigating
  useEffect(() => {
    setMenuOpen(false);
    setNotifOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (menuRef.current && !menuRef.current.contains(target)) {
        setMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(target)) {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleToggleNotifications = () => {
    const next = !notifOpen;
    setNotifOpen(next);
    setMenuOpen(false);
    if (next) fetchNotifications();
  };

  const handleMarkRead = async (id: string) => {
    try {
      await api.patch(`/notifications/${id}/read`);
      setNotifications((prev) =>
        prev.map((n) => (n.notification_id === id ? { ...n, is_read: true } : n))
      );
      setUnreadCount((c) => Math.max(0, c - 1));
    } catch {
      // Keep UI unchanged on failure
    }
  };

  const handleMarkAllRead = async () => {
    try {
      await api.post('/notifications/read-all');
      setNotifications((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnreadCount(0);
    } catch {
      // Keep UI unchanged on failure
    }
  };

  const toggleLanguage = () => {
    const nextLang = i18n.language === 'hi' ? 'en' : 'hi';
    i18n.changeLanguage(nextLang);
  };

  const handleLogout = async () => {
    setMenuOpen(false);
    await logout();
    navigate('/');
  };

  const isHindi = i18n.language === 'hi';

  // Clean, non-duplicated primary navigation
  const navItems = [
    { label: isHindi ? 'मुख्य' : 'Home', path: '/' },
    { label: isHindi ? 'सेवाएं' : 'Services', path: '/services' },
    { label: isHindi ? 'योजनाएं' : 'Schemes', path: '/schemes' },
    { label: isHindi ? 'ट्रैक' : 'Track', path: '/track' },
    { label: isHindi ? 'सहायता' : 'Help', path: '/help' }
  ];

  const citizenLinks = [
    { label: isHindi ? 'मेरा डैशबोर्ड' : 'My Dashboard', path: '/dashboard', icon: LayoutDashboard },
    { label: isHindi ? 'प्रोफ़ाइल व सुरक्षा' : 'Profile & Security', path: '/profile', icon: UserCheck },
    { label: isHindi ? 'दस्तावेज़ वॉल्ट' : 'Document Vault', path: '/vault', icon: FileText },
    { label: isHindi ? 'सहमति प्रबंधन' : 'Consent Dashboard', path: '/consents', icon: Shield },
    { label: isHindi ? 'शिकायतें' : 'Grievances', path: '/grievances', icon: AlertCircle }
  ];

  const adminLinks = [
    { label: 'Admin Control Portal', path: '/admin', icon: Shield },
    { label: 'Health Monitor', path: '/admin/health', icon: Activity },
    { label: 'Audit Logs', path: '/admin/audit', icon: ScrollText }
  ];

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur border-b border-[#E2E8F0] shadow-sm">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-20 flex items-center justify-between gap-4">
        {/* Left: Emblem & Wordmark */}
        <Link to="/" className="flex items-center gap-3 shrink-0 group">
          <div className="w-10 h-10 rounded-full overflow-hidden border-2 border-amber-500/40 shadow-sm group-hover:scale-105 transition-transform bg-[#08234D] flex items-center justify-center shrink-0">
            <img
              src="/india_gov_emblem.jpg"
              alt="SETU Government of India Emblem Logo"
              className="w-full h-full object-cover scale-100"
            />
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5">
              <span className="text-xl sm:text-2xl font-black text-[#08234D] tracking-tight">SETU</span>
              <span className="text-[9px] font-extrabold bg-amber-500 text-slate-950 px-2 py-0.5 rounded uppercase tracking-wider shadow-xs">
                GOVT GATEWAY
              </span>
            </div>
            <p className="text-[10px] text-slate-500 font-semibold leading-none mt-0.5 flex items-center gap-1">
              <span>सत्यमेव जयते</span>
              <span>•</span>
              <span>Interoperability Portal</span>
            </p>
          </div>
        </Link>

        {/* Center: Primary Nav (Desktop only) */}
        <nav className="hidden md:flex items-center gap-6" aria-label="Primary navigation">
          {navItems.map((item) => {
            const isActive = location.pathname === item.path;
            return (
              <Link
                key={item.path}
                to={item.path}
                className={`text-sm font-bold transition-colors py-1 border-b-2 ${
                  isActive
                    ? 'border-[#08234D] text-[#08234D]'
                    : 'border-transparent text-slate-600 hover:text-[#08234D]'
                }`}
              >
                {item.label}
              </Link>
            );
          })}
        </nav>

        {/* Right: Single Bell (citizens only) + Role-Separated Profile Menu */}
        <div className="flex items-center gap-2.5">
          {user ? (
            <>
              {/* Notification Bell Dropdown (citizens only) */}
              {user.role !== 'ADMIN' && (
              <div className="relative" ref={notifRef}>
                <button
                  type="button"
                  onClick={handleToggleNotifications}
                  aria-label="Notifications"
                  aria-expanded={notifOpen}
                  title="Notifications"
                  className="relative p-2.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-[#08234D] border border-slate-200 transition-colors cursor-pointer"
                >
                  <Bell className="w-4 h-4" />
                  {unreadCount > 0 && (
                    <span className="absolute -top-1 -right-1 min-w-[18px] h-[18px] px-1 rounded-full bg-rose-600 text-white text-[10px] font-black flex items-center justify-center">
                      {unreadCount > 9 ? '9+' : unreadCount}
                    </span>
                  )}
                </button>

                {notifOpen && (
                  <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white rounded-2xl border border-slate-200 shadow-xl z-50 overflow-hidden">
                    <div className="px-4 py-3 border-b border-slate-100 flex items-center justify-between">
                      <span className="text-xs font-extrabold text-[#08234D]">
                        {isHindi ? 'सूचनाएं' : 'Notifications'}
                        {unreadCount > 0 ? ` (${unreadCount})` : ''}
                      </span>
                      {unreadCount > 0 && (
                        <button
                          type="button"
                          onClick={handleMarkAllRead}
                          className="text-[11px] font-bold text-[#08234D] hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <CheckCheck className="w-3.5 h-3.5" />
                          {isHindi ? 'सभी पढ़ा हुआ' : 'Mark all read'}
                        </button>
                      )}
                    </div>

                    <div className="max-h-80 overflow-y-auto divide-y divide-slate-100">
                      {notifLoading ? (
                        <div className="py-8 flex items-center justify-center gap-2 text-xs text-slate-500">
                          <Loader2 className="w-4 h-4 animate-spin text-[#08234D]" />
                          Loading...
                        </div>
                      ) : notifications.length === 0 ? (
                        <div className="py-8 text-center text-xs text-slate-500 px-4">
                          {isHindi ? 'कोई सूचना नहीं है।' : "You're all caught up! No notifications yet."}
                        </div>
                      ) : (
                        notifications.slice(0, 12).map((n) => (
                          <button
                            key={n.notification_id}
                            type="button"
                            onClick={() => {
                              if (!n.is_read) handleMarkRead(n.notification_id);
                            }}
                            className={`w-full text-left px-4 py-3 text-xs transition-colors cursor-pointer ${
                              n.is_read
                                ? 'bg-white hover:bg-slate-50 text-slate-600'
                                : 'bg-blue-50/70 hover:bg-blue-50 text-slate-900'
                            }`}
                          >
                            <div className="flex items-start justify-between gap-2">
                              <span className="font-bold">{n.title}</span>
                              {!n.is_read && (
                                <span className="w-2 h-2 rounded-full bg-blue-600 shrink-0 mt-1" />
                              )}
                            </div>
                            <p className="mt-0.5 text-[11px] text-slate-600 leading-relaxed">
                              {n.message}
                            </p>
                            <p className="mt-1 text-[10px] text-slate-400">
                              {new Date(n.created_at).toLocaleString()}
                            </p>
                          </button>
                        ))
                      )}
                    </div>

                    <div className="px-4 py-2.5 border-t border-slate-100 bg-slate-50 text-center">
                      <Link
                        to="/dashboard"
                        onClick={() => setNotifOpen(false)}
                        className="text-xs font-bold text-[#08234D] hover:underline"
                      >
                        {isHindi ? 'डैशबोर्ड पर सभी देखें →' : 'View all & preferences on Dashboard →'}
                      </Link>
                    </div>
                  </div>
                )}
              </div>
              )}

              {/* Unified Profile & Account Dropdown (strictly role-separated) */}
              <div className="relative" ref={menuRef}>
                <button
                  type="button"
                  onClick={() => setMenuOpen((prev) => !prev)}
                  aria-expanded={menuOpen}
                  aria-haspopup="menu"
                  className="flex items-center gap-2 bg-slate-100 hover:bg-slate-200 text-[#0F172A] px-2.5 py-1.5 rounded-xl text-sm font-bold transition-all border border-slate-200 cursor-pointer"
                >
                  <div className="w-7 h-7 rounded-full bg-[#08234D] text-amber-400 font-black flex items-center justify-center text-xs shrink-0 border border-amber-400 uppercase">
                    {(user.profile?.full_name || user.email || 'U').charAt(0).toUpperCase()}
                  </div>
                  <span className="hidden sm:inline max-w-[130px] truncate text-xs text-[#08234D]">
                    {user.profile?.full_name || user.email}
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-slate-500 transition-transform ${menuOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {menuOpen && (
                  <div
                    role="menu"
                    className="absolute right-0 mt-2 w-64 bg-white rounded-2xl border border-slate-200 shadow-xl py-2 z-50 overflow-hidden"
                  >
                    {/* User Info Header */}
                    <div className="px-4 py-2.5 border-b border-slate-100">
                      <div className="text-xs font-extrabold text-[#08234D] truncate">
                        {user.profile?.full_name || user.email}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate">{user.email}</div>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-50 text-[#08234D] border border-blue-200">
                        {user.role}
                      </span>
                    </div>

                    {/* Role-Separated Menu Links */}
                    {user.role === 'ADMIN' ? (
                      <div className="py-1">
                        <div className="px-4 py-1 text-[10px] font-extrabold uppercase tracking-wider text-amber-700">
                          {isHindi ? 'प्रशासन पैनल' : 'Administration'}
                        </div>
                        {adminLinks.map((item) => {
                          const Icon = item.icon;
                          return (
                            <Link
                              key={item.path}
                              to={item.path}
                              onClick={() => setMenuOpen(false)}
                              className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-amber-50 hover:text-[#08234D]"
                            >
                              <Icon className="w-4 h-4 text-amber-600" />
                              <span>{item.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="py-1">
                        {citizenLinks.map((item) => {
                          const Icon = item.icon;
                          return (
                            <Link
                              key={item.path}
                              to={item.path}
                              onClick={() => setMenuOpen(false)}
                              className="flex items-center gap-2.5 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-[#08234D]"
                            >
                              <Icon className="w-4 h-4 text-slate-400" />
                              <span>{item.label}</span>
                            </Link>
                          );
                        })}
                      </div>
                    )}

                    {/* Language & Logout */}
                    <div className="border-t border-slate-100 pt-1">
                      <button
                        type="button"
                        onClick={toggleLanguage}
                        className="w-full flex items-center justify-between px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        <span className="flex items-center gap-2.5">
                          <Globe className="w-4 h-4 text-amber-600" />
                          <span>{isHindi ? 'भाषा बदलें' : 'Language'}</span>
                        </span>
                        <span className="text-[11px] font-bold text-[#08234D]">
                          {isHindi ? 'हिंदी → EN' : 'EN → हिंदी'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={handleLogout}
                        className="w-full flex items-center gap-2.5 px-4 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50 cursor-pointer"
                      >
                        <LogOut className="w-4 h-4" />
                        <span>{isHindi ? 'लॉग आउट' : 'Sign Out'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={toggleLanguage}
                className="hidden sm:flex items-center gap-1.5 border border-[#E2E8F0] bg-white hover:bg-slate-50 text-[#0F172A] px-3 py-2 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                title="Switch Language"
              >
                <Globe className="w-4 h-4 text-amber-600" />
                <span>{isHindi ? 'हिंदी' : 'English'}</span>
              </button>

              <button
                type="button"
                onClick={onOpenLogin}
                className="flex items-center gap-2 bg-[#08234D] hover:bg-[#0F346C] text-white px-4 py-2.5 rounded-xl text-xs font-bold shadow-sm transition-all border border-amber-500/30 cursor-pointer"
              >
                <LogIn className="w-4 h-4 text-amber-400" />
                <span>{t('nav.login')}</span>
              </button>
            </>
          )}

          {/* Hamburger strictly for mobile viewports */}
          <button
            type="button"
            onClick={onOpenDrawer}
            className="md:hidden p-2 rounded-xl text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
            aria-label="Open mobile menu"
          >
            <Menu className="w-6 h-6 text-[#08234D]" />
          </button>
        </div>
      </div>
    </header>
  );
};
