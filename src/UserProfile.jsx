import React, { useState } from 'react';
import { useAuth } from './AuthContext';
import './AuthModal.css';

const UserProfile = ({ isOpen, onClose }) => {
  const { user, updateProfile, logout } = useAuth();
  const [formData, setFormData] = useState({
    full_name: user?.full_name || '',
    username: user?.username || ''
  });
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setMessage('');
    setError('');

    const result = await updateProfile(formData);
    
    if (result.success) {
      setMessage('Profile updated successfully!');
      setTimeout(() => setMessage(''), 3000);
    } else {
      setError(result.error);
    }
    
    setLoading(false);
  };

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    });
  };

  const handleLogout = () => {
    logout();
    onClose();
  };

  if (!isOpen || !user) return null;

  return (
    <div className="auth-modal-overlay" onClick={onClose}>
      <div className="auth-modal" onClick={(e) => e.stopPropagation()}>
        <div className="auth-modal-header">
          <h2>Profile Settings</h2>
          <button className="auth-modal-close" onClick={onClose}>×</button>
        </div>
        
        <div style={{ padding: '0 24px 24px 24px' }}>
          <div style={{ 
            background: 'var(--background-primary)', 
            padding: '16px', 
            borderRadius: '8px', 
            marginBottom: '24px' 
          }}>
            <h3 style={{ margin: '0 0 12px 0', color: 'var(--text-primary)' }}>Account Information</h3>
            <p style={{ margin: '4px 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              <strong>Email:</strong> {user.email}
            </p>
            <p style={{ margin: '4px 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              <strong>Member since:</strong> {new Date(user.created_at).toLocaleDateString()}
            </p>
            <p style={{ margin: '4px 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              <strong>Daily query limit:</strong> {user.daily_query_limit}
            </p><p style={{ margin: '4px 0', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
              <strong>Max sessions:</strong> {user.max_sessions}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="auth-form" style={{ padding: 0 }}>
            {message && (
              <div style={{ 
                background: 'rgba(76, 175, 80, 0.1)', 
                color: 'var(--accent-color)', 
                padding: '12px 16px', 
                borderRadius: '6px', 
                marginBottom: '20px',
                border: '1px solid rgba(76, 175, 80, 0.3)'
              }}>
                {message}
              </div>
            )}
            
            {error && <div className="auth-error">{error}</div>}
            
            <div className="form-group">
              <label htmlFor="full_name">Full Name</label>
              <input
                type="text"
                id="full_name"
                name="full_name"
                value={formData.full_name}
                onChange={handleChange}
                placeholder="Enter your full name"
              />
            </div>
            
            <div className="form-group">
              <label htmlFor="username">Username</label>
              <input
                type="text"
                id="username"
                name="username"
                value={formData.username}
                onChange={handleChange}
                required
              />
            </div>
            
            <div style={{ display: 'flex', gap: '12px', flexDirection: 'column' }}>
              <button 
                type="submit" 
                className="auth-button primary"
                disabled={loading}
              >
                {loading ? 'Updating...' : 'Update Profile'}
              </button>
              
              <button 
                type="button" 
                onClick={handleLogout}
                style={{
                  background: 'var(--error-color)',
                  color: 'white',
                  border: 'none',
                  padding: '12px 20px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '1rem',
                  fontWeight: '600',
                  transition: 'background 0.2s'
                }}
                onMouseOver={(e) => e.target.style.background = '#d32f2f'}
                onMouseOut={(e) => e.target.style.background = 'var(--error-color)'}
              >
                Sign Out
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
};

export default UserProfile;