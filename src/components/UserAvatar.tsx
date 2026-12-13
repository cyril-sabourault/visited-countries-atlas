import { useEffect, useState } from 'react';
import type { AuthUser } from '../domain/types';

interface UserAvatarProps {
  user: AuthUser;
  size?: 'sm' | 'md';
}

export function getUserInitial(user: AuthUser): string {
  const source = (user.displayName || user.email || 'U').trim();
  return source.charAt(0).toUpperCase() || 'U';
}

export function UserAvatar({ user, size = 'sm' }: UserAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);

  useEffect(() => {
    setImgFailed(false);
  }, [user.photoURL]);

  const showImage = Boolean(user.photoURL) && !imgFailed;
  const initial = getUserInitial(user);

  return (
    <span className={`user-avatar user-avatar-${size}`} aria-hidden="true">
      {showImage ? (
        <img
          src={user.photoURL!}
          alt=""
          referrerPolicy="no-referrer"
          className="user-avatar-img"
          onError={() => setImgFailed(true)}
        />
      ) : (
        <span className="user-avatar-initial">{initial}</span>
      )}
    </span>
  );
}
