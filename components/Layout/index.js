export default function Layout({ children }) {
  return (
    <div className="relative overflow-hidden min-h-screen">
      <div className="ascii-background" aria-hidden="true" />

      <main className="container mx-auto mb-16 tablet:max-w-screen-laptop tablet:px-[clamp(0.75rem,8vw-3rem,2rem)] relative z-10">
        {children}
      </main>
    </div>
  );
}
