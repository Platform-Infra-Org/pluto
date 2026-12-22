import {PageBlueprint,createFrontendPlugin,createRouteRef} from '@backstage/frontend-plugin-api';
import ChatBubbleOutlineIcon from '@material-ui/icons/ChatBubbleOutline';
const rootRouteRef=createRouteRef();
const page=PageBlueprint.make({name:'chat',params:{path:'/ai',title:'Platform AI',icon:<ChatBubbleOutlineIcon/>,routeRef:rootRouteRef,
  loader:()=>import('./AiChatPage').then(m=><m.AiChatPage/>),
}});
export default createFrontendPlugin({pluginId:'ai-chat',extensions:[page],routes:{root:rootRouteRef}});
