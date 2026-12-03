(() => {
  const colors = {'default':'#141514','purple-pink':'#15101c','forest-dark':'#151715','paper-light':'#f6f5f0','midnight-oled':'#07080b'};
  const key = 'estudometro_theme';
  const valid = value => Object.hasOwn(colors,value) ? value : 'default';
  function apply(value){
    const name=valid(value);
    document.documentElement.dataset.theme=name;
    document.querySelector('meta[name="theme-color"]').content=colors[name];
    for(const radio of document.querySelectorAll('input[name="visualTheme"]')) radio.checked=radio.value===name;
    return name;
  }
  window.studyTheme={valid,apply, color:token=>getComputedStyle(document.documentElement).getPropertyValue('--'+token).trim()};
  let initial;
  try{initial=localStorage.getItem(key)}catch{}
  apply(initial);
  window.addEventListener('storage',e=>{if(e.key===key)apply(e.newValue)});
})();
