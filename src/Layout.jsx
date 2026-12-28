export function ErrorMessage({ children }) {
  return <p role="alert" className="text-lg text-oxide">{children}</p>;
}

export default function Layout({ title, panel, children }) {
  return (
    <main className="mx-auto grid max-w-6xl gap-10 px-5 pb-16 sm:px-8 lg:grid-cols-2 lg:gap-16">
      <div className="flex flex-col gap-7">
        <h1 className="text-4xl leading-tight font-semibold text-balance sm:text-5xl">{title}</h1>
        {children}
      </div>
      <div>{panel}</div>
    </main>
  );
}
