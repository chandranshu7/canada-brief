import { test, expect, vi } from 'vitest';
import {render, screen, fireEvent, waitFor, act} from '@testing-library/react';
import {NewsFeed} from '@/components/NewsFeed';
import {ArticleDetailModal} from '@/components/ArticleDetailModal';
import {loadAppPreferences} from '@/lib/locationPreference';
import {saveStory,getSavedStories} from '@/lib/savedStories';
import {fetchNewsPage} from '@/lib/api';

vi.mock('@/lib/api',()=>({DEFAULT_PAGE_SIZE:15,fetchNewsPage:vi.fn()}));
vi.mock('@/components/FeedTopBar',()=>({FeedTopBar:({search,onSearchChange}:any)=><input aria-label="Search" value={search} onChange={e=>onSearchChange(e.target.value)}/>}));
vi.mock('@/components/DailyBriefCard',()=>({DailyBriefCard:()=>null}));
vi.mock('@/components/FeedCard',()=>({FeedCard:({article,onOpen,onToggleBookmark}:any)=><div><button onClick={()=>onOpen(article)}>{article.title}</button><button onClick={()=>onToggleBookmark(article)}>Bookmark {article.title}</button></div>}));
const story=(title='Original',id=1)=>({id,title,summary:'A factual summary. More information.',source:'CBC',link:`https://example.com/${id}`});
const result=(title='Original',id=1)=>({articles:[story(title,id)],totalCount:1,page:1,pageSize:15,refreshPending:false});
const mockFetch=vi.mocked(fetchNewsPage);

test('older search cannot overwrite a newer result even if transport ignores cancellation',async()=>{
 let oldResolve:any;
 mockFetch.mockImplementation(async options=>{
  if(options.search==='old')return new Promise(resolve=>{oldResolve=resolve;});
  return result(options.search==='new'?'New result':'Original',3);
 });
 render(<NewsFeed/>);
 await screen.findByRole('button',{name:'Original',exact:true});
 fireEvent.change(screen.getByLabelText('Search'),{target:{value:'old'}});
 await waitFor(()=>expect(oldResolve).toBeTypeOf('function'));
 fireEvent.change(screen.getByLabelText('Search'),{target:{value:'new'}});
 await screen.findByRole('button',{name:'New result',exact:true});
 await act(async()=>oldResolve(result('Old result',2)));
 expect(screen.queryByRole('button',{name:'Old result',exact:true})).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'New result',exact:true})).toBeInTheDocument();
});

test('bookmarks remain visible after a feed request fails',async()=>{
 mockFetch.mockResolvedValue(result());render(<NewsFeed/>);
 await screen.findByRole('button',{name:'Original',exact:true});
 fireEvent.click(screen.getByRole('button',{name:'Bookmark Original'}));
 mockFetch.mockRejectedValue(new Error('API offline'));
 fireEvent.change(screen.getByLabelText('Search'),{target:{value:'offline'}});
 await screen.findByText('API offline');
 fireEvent.click(screen.getAllByRole('button',{name:'Saved',exact:true})[0]);
 expect(screen.getByRole('button',{name:'Original',exact:true})).toBeInTheDocument();
 expect(screen.queryByText('API offline')).not.toBeInTheDocument();
});

test('modal focus enters, wraps in both directions, and returns on close',()=>{
 const opener=document.createElement('button');document.body.append(opener);opener.focus();
 const {unmount}=render(<ArticleDetailModal article={story()} onClose={()=>{}} onToggleBookmark={()=>{}}/>);
 const dialog=screen.getByRole('dialog');expect(dialog.contains(document.activeElement)).toBe(true);
 const link=screen.getByRole('link',{name:'Read Full Article'});link.focus();fireEvent.keyDown(document,{key:'Tab'});
 expect(dialog.contains(document.activeElement)).toBe(true);expect(document.activeElement).not.toBe(link);
 fireEvent.keyDown(document,{key:'Tab',shiftKey:true});expect(link).toHaveFocus();
 unmount();expect(opener).toHaveFocus();opener.remove();
});

test('storage denied does not prevent feed preferences loading',()=>{
 const spy=vi.spyOn(Storage.prototype,'getItem').mockImplementation(()=>{throw new DOMException('denied');});
 expect(loadAppPreferences().feedMode).toBe('general');spy.mockRestore();
});

test('bookmarks preserve video metadata',()=>{
 saveStory({...story(),video_url:'https://youtube.com/watch?v=abcdefghijk'});
 expect(getSavedStories()[0].video_url).toBe('https://youtube.com/watch?v=abcdefghijk');
});

test('local preferences do not show the prefetched national feed while loading',async()=>{
 localStorage.setItem('canada_brief_prefs_v2',JSON.stringify({feedMode:'local',location:{city:'Ottawa',province:'Ontario',province_code:'ON',slug:'ottawa-on',label:'Ottawa'}}));
 let resolve:any;mockFetch.mockImplementation(()=>new Promise(r=>{resolve=r;}));
 render(<NewsFeed initialPage={result('National story')}/>);
 await waitFor(()=>expect(resolve).toBeTypeOf('function'));
 expect(screen.queryByRole('button',{name:'National story',exact:true})).not.toBeInTheDocument();
 await act(async()=>resolve(result('Local story')));
 expect(screen.getByRole('button',{name:'Local story',exact:true})).toBeInTheDocument();
});

test('server-prefetched stories stay visible until the fresh visit request completes',async()=>{
 let resolve:any;mockFetch.mockImplementation(()=>new Promise(r=>{resolve=r;}));
 render(<NewsFeed initialPage={result('Cached story')}/>);
 await waitFor(()=>expect(resolve).toBeTypeOf('function'));
 expect(screen.getByRole('button',{name:'Cached story',exact:true})).toBeInTheDocument();
 await act(async()=>resolve(result('Fresh story',2)));
 expect(screen.getByRole('button',{name:'Fresh story',exact:true})).toBeInTheDocument();
 expect(screen.queryByRole('button',{name:'Cached story',exact:true})).not.toBeInTheDocument();
});

test('returning to the tab fetches updates and coalesces duplicate focus events',async()=>{
 mockFetch.mockResolvedValue(result());render(<NewsFeed/>);
 await screen.findByRole('button',{name:'Original',exact:true});
 const clock=vi.spyOn(Date,'now').mockReturnValue(Date.now()+10_000);
 const before=mockFetch.mock.calls.length;
 mockFetch.mockResolvedValue(result('Updated',2));
 fireEvent.focus(window);
 await screen.findByRole('button',{name:'Updated',exact:true});
 expect(mockFetch.mock.calls.length).toBe(before+1);
 fireEvent.focus(window);
 expect(mockFetch.mock.calls.length).toBe(before+1);
 clock.mockRestore();
});
