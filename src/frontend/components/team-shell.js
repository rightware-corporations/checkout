import { leaveTeam } from "@/backend/team/actions";
import "./team.css";

// Collaborator shell: brand, role and session in one bar; exit is a secondary action.
export function TeamHeader({ role, username, title, description }) {
  return <>
    <header className="ox-v1-team-brand">
      <img src="/brand/negativo.svg" alt="ORDERX" width="190" height="37"/>
      <div className="ox-team-session">
        <span className="ox-team-role">{role}</span>
        {username && <span className="ox-team-user">{username}</span>}
        <form action={leaveTeam}><button className="ox-team-exit">Sair</button></form>
      </div>
    </header>
    <div className="ox-team-heading"><h1>{title}</h1>{description && <p>{description}</p>}</div>
  </>;
}

// Presentation labels for proposal states stored as pending/approved/rejected.
export const proposalLabel = state => ({ pending: "Pendente", approved: "Aprovada", rejected: "Rejeitada" })[state] ?? state;
