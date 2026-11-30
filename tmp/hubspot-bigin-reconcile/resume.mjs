for(let attempt=0;attempt<12;attempt++){
 try{await import('./import.mjs?attempt='+attempt);await import('./verify.mjs');break;}catch(e){console.log(new Date().toISOString(),e.message);if(!e.message.includes('authentication failed')){process.exitCode=1;break;}if(attempt===11){process.exitCode=1;break;}await new Promise(resolve=>setTimeout(resolve,90000));}
}
