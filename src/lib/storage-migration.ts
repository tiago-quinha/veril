/**
 * Runs in <head>, before any app code reads storage. Moves data saved in this browser
 * under the previous key prefix to the current one, so nobody loses chats or settings.
 */
export const STORAGE_MIGRATION_SCRIPT = `(function(){
  [function(){return localStorage},function(){return sessionStorage}].forEach(function(get){
    try{
      var s=get();
      Object.keys(s).forEach(function(k){
        var m=/^leger_(?:os_)?(.+)$/.exec(k);
        if(!m)return;
        var v=s.getItem(k),n="veril_"+m[1];
        s.removeItem(k);
        if(v===null||s.getItem(n)!==null)return;
        try{s.setItem(n,v)}catch(e){s.setItem(k,v)}
      });
    }catch(e){}
  });
})();`
