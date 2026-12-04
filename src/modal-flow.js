// Um erro de validação ou do banco mantém o formulário disponível para correção.
export async function commitModal(write, close) {
  let committed=false;
  try {
    const afterCommit=await write();
    committed=true;
    return afterCommit;
  } finally {
    if(committed)close();
  }
}

// Cada painel pode falhar de forma independente depois de uma gravação bem-sucedida.
export async function updateViews(steps,report=(name,error)=>console.error('Atualização da tela: '+name,error)){
  const results=await Promise.all(Object.entries(steps).map(async ([name,update])=>{
    try{return (await update())!==false;}
    catch(error){report(name,error);return false;}
  }));
  return results.every(Boolean);
}
