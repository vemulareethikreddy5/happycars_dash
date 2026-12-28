import LoginForm from "../../../components/LoginForm";
export const dynamic = "force-dynamic";
export const metadata = { title: "Sign in · Happy Cars Hyderabad" };
export default function Locked() {
  return (
    <LoginForm
      heading="Fleet desk locked"
      subtitle="Sign in with your username or email to open your staff workspace."
      returnTo="/"
    />
  );
}
