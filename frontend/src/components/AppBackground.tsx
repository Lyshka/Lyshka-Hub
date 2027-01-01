export type AppBackgroundVariant =
  | 'launcher'
  | 'meds'
  | 'cats'
  | 'games'
  | 'rates'
  | 'gifts'
  | 'debts'
  | 'shopping'
  | 'admin';

type AppBackgroundProps = {
  variant: AppBackgroundVariant;
};

export function AppBackground({ variant }: AppBackgroundProps) {
  return (
    <>
      <div className={`app-bg app-bg-${variant}`} aria-hidden />
      <div className="app-orb app-orb-a" aria-hidden />
      {variant === 'launcher' || variant === 'admin' ? (
        <div className="app-orb app-orb-b" aria-hidden />
      ) : null}
      {variant === 'launcher' ? <div className="app-grid" aria-hidden /> : null}
    </>
  );
}
