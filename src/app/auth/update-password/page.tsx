import { UpdatePasswordForm } from "./update-password-form";
import { tryPublicEnv } from "@/lib/env/public";

export default function UpdatePasswordPage() {
  return <UpdatePasswordForm configured={tryPublicEnv() !== null} />;
}
