import { AcceptInvitation } from "@/components/accept-invitation";
export default async function InvitationPage({params}:{params:Promise<{id:string}>}){return <AcceptInvitation id={(await params).id}/>;}
