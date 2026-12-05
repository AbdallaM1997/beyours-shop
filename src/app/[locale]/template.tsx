/** Each page slides gently into place when you move around the shop (re-mounted on every navigation). */
export default function Template({ children }: { children: React.ReactNode }) {
  return <div className="animate-page-in">{children}</div>;
}
