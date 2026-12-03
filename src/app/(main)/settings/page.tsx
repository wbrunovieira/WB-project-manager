import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { ApiKeysClient } from "@/components/settings/api-keys-client";

export default async function SettingsPage() {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  return (
    <div className="min-h-screen bg-surface p-8">
      <div className="max-w-2xl">
        <h1 className="text-2xl font-semibold text-gray-100">API Keys</h1>
        <p className="mt-2 mb-6 text-sm text-gray-400">
          Chaves para agentes e integrações. Cada uma age como você, com o seu acesso.
        </p>
        <ApiKeysClient />
      </div>
    </div>
  );
}
