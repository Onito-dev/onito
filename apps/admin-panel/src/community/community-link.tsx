import Link from 'next/link';
import type { ComponentProps } from 'react';
export default function CommunityLink({href,...props}:ComponentProps<typeof Link>){
 const path=typeof href==='string' && href.startsWith('/')?'/community'+(href==='/'?'':href):href;
 return <Link {...props} href={path}/>;
}
