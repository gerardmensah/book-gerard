import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-md px-4 py-16 text-center">
      <h1 className="h1">Not found</h1>
      <p className="mt-2 text-sm text-muted">That page does not exist, or you do not have access to it.</p>
      <Link href="/" className="btn-navy mt-4">Go home</Link>
    </main>
  );
}
