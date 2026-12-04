https://youtu.be/mgbbAdTcUG8

In this video I go over a pretty extensive tutorial on infinite series, its definition, and many examples to elaborate in great detail. An infinite series is the summation of a sequence of terms as the terms approach an infinite number of terms and follow from my earlier video on infinite sequences; thus much of the previous video applies to this video. Several important series are covered such as the Geometric series and the Harmonic Series covered. Also, several interesting derivation techniques are utilized such as partial fraction decomposition and the amazing telescoping sum concept. I go over many examples and 2 important exercises from my calculus book (Early Transcendentals by James Stewart) to make the concept of infinite series, and their divergence or convergence, much more clear. 

▶️ Watch on 3Speak - [YouTube](https://youtu.be/mgbbAdTcUG8) - [Odysee](https://odysee.com/@mes:8/Infinite-Series-Definition-Examples-Geometric-More:0) - [BitChute](https://www.bitchute.com/video/vQVZLk3jy52L/) - [Rumble](https://rumble.com/v20tlmu-infinite-series-definition-examples-geometric-series-harmonic-series-telesc.html) - [PDF notes](https://1drv.ms/b/s!As32ynv0LoaIh8gxUmX71Fk9dZ5_wg) - [Excel File](https://1drv.ms/x/s!As32ynv0LoaIh8gwtUIvFFz4HKE0DA) - [Notes](https://peakd.com/mathematics/@mes/infinite-series-definition-examples-geometric-series-harmonics-series-telescoping-sum-more)  - [Playlist](https://www.youtube.com/playlist?list=PLai3U8-WIK0FfxN_I9trdgSnWtJS-6wK1) - [Sequences and Series](https://www.youtube.com/playlist?list=PLai3U8-WIK0EXHAJ3vRg0T_kKEyPah1Lz) - [MES Links](https://mes.fm/links)

![Infinite Series.jpeg](https://cdn.steemitimages.com/DQmQdvWsD465L5NE55PmEQQyacRniVmA11fC1dKsMpMYpkR/Infinite%20Series.jpeg)

### Timestamps

The topics and sections covered in this video are listed below with their timestamps:

1. @ 1:34 - Infinite Series and Notation
    - @ 8:29 - Definition 1
2. @ 13:11 - Example 1: Geometric Series
    - @ 27:43 - Example 2
    - @ 32:49  - Example 3
    - @ 39:49 - Example 4 
    - @ 48:28 - Example 5
3. @ 51:10 - Example 6: Telescoping Sum
4. @ 1:01:31 - Example 7: Harmonic Series
5. @ 1:10:30 - Theorem 1
    - @ 1:16:02 - Test for Divergence 
    - @ 1:17:30 - Example 8 
6. @ 1:20:35 - Theorem 2
    - @ 1:28:15 - Example 9 
7. End of Chapter Exercises 
    - @ 1:35:10 - Exercise 1
    - @ 1:45:43 - Exercise 2
---

### View Video Notes Below!

---

>- [MES Links](https://mes.fm/links) - [Donate](https://mes.fm/donate) - [Telegram](https://t.me/meslinks) -  [MES Truth](https://www.youtube.com/@mestruth) - [Hive blockchain tutorial](https://peakd.com/hive-181335/@mes/tdvxnmej) - [Video playback speed tutorial](https://peakd.com/video/@mes/play-videos-at-faster-or-slower-speeds-on-any-website) - [Where Did the Towers Go? by Dr. Judy Wood](http://wheredidthetowersgo.com) + MANY more links…
>- **Reuse of my videos:** Feel free to make use of / re-upload / monetize my videos as long as you provide a **link** to the original video.
>- **Fight back against censorship:** Bookmark sites/channels/accounts and check periodically. - [Archive webpages](https://chrome.google.com/webstore/detail/archive-page/gcaimhkfmliahedmeklebabdgagipbia) - [ArcHive](https://dhenz14.github.io/archive/index.html)

---

# Infinite Series

## Topics to Cover

1. Infinite Series and Notation
    - Definition 1
2. Example 1: Geometric Series
    - Example 2
    - Example 3
    - Example 4
    - Example 5
3. Example 6: Telescoping Sum
4. Example 7: Harmonic Series
5. Theorem 1
    - Test for Divergence
    - Example 8
6. Theorem 2
    - Example 9
7. End of Chapter Exercises
    - Exercise 1
    - Exercise 2
	
# Infinite Series and Notation

If we try to add the terms of an infinite sequence {a<sub>n</sub>}<sup>∞</sup><sub>n=1</sub> we get an expression of the form

a<sub>1</sub> + a<sub>2</sub> + a<sub>3</sub> + … + a<sub>n</sub> + …
	
which is called an infinite series (or just a series) and is denoted, for short, by the symbol

![](https://cdn.steemitimages.com/DQmY3QAu9mhdhQhJ2WvntXfgSJN8v77Tz64WK9LuBRzuiDj/image.png)

But does it make sense to talk about the sum of infinitely many terms?

It would be impossible to find a finite sum for the series:

1 + 2 + 3 + 4 + 5 + … + n + … 

because if we start adding the terms we get the cumulative sums 1, 3, 6, 10, 15, 21, … and, after the n-th term, we get n(n + 1)/2, which becomes very large as n increases.

>**MES Note:** Recall the proof for this formula for the sum of consecutive integers is shown in my earlier video: [https://youtu.be/tpkzn2e5mtI](https://youtu.be/tpkzn2e5mtI)
	
However, if we start to add the terms of the series:

1/2 + 1/4 + 1/8 + 1/16 + 1/32 + 1/64 + … + 1/2<sup>n</sup> + …
	
The following table shows that as we add more and more terms, these partial sums become closer and closer to 1.
	
>**MES Note 1:** This is similar to my earlier video on Zeno's Paradox in which walking to any given wall is "impossible" since you need to first walk half the distance at each interval thus never reaching it; hence the idea of "limits" arises: [http://youtu.be/Uq-8CGkyyqE](http://youtu.be/Uq-8CGkyyqE)

>**MES Note 2:** The following Excel spreadsheet file link will be used through this video so make sure to download it and play around with it!

https://1drv.ms/x/s!As32ynv0LoaIh8gwtUIvFFz4HKE0DA
	
>Retrieved: 18 June 2019
>Archive: Not Available	

![](https://cdn.steemitimages.com/DQma27amMLjdHy39Cf3dXk3Uqus7LmLwjRUnwnHZyzTYZSW/image.png)	

In fact, by adding sufficiently many terms of the series we can make the partial sums as close as we like to 1.

So it seems reasonable to say that the sum of this infinite series is 1 and to write:

![](https://cdn.steemitimages.com/DQmXKojuXCUsCAZnrf4ZzLrBStUidDZBWwzgH1ET1n9cmut/image.png)

We use a similar idea to determine whether or not a general series has a sum.

Consider the following partial sums:

s<sub>1</sub> = a<sub>1</sub>
s<sub>2</sub> = a<sub>1</sub> + a<sub>2</sub>
s<sub>3</sub> = a<sub>1</sub> + a<sub>2</sub> + a<sub>3</sub>
s<sub>4</sub> = a<sub>1</sub> + a<sub>2</sub> + a<sub>3</sub> + a<sub>4</sub>

and, in general, 

![](https://cdn.steemitimages.com/DQmcSnH5u23cufxhQQdKigcmFfYK97P2aYRFRscQPSKX6FF/image.png)


These partial sums form a new sequence {s<sub>n</sub>}, which may or may not have a limit.

If lim <sub>n→∞</sub> s<sub>n</sub> = s exists (as a finite number), then, as in the preceding example, we call it the sum of the infinite series ∑a<sub>n</sub>.

---

## Definition 1

Given the series ∑<sup>∞</sup><sub>n=1</sub> a<sub>n</sub> = a<sub>1</sub> + a<sub>2</sub> + a<sub>3</sub> + …, let s<sub>n</sub> denote its n-th partial sum:
	
![](https://cdn.steemitimages.com/DQmcnYvMmBZNrdscpqPhfekwo8fL77DEAxcHVi1kjmkYt4W/image.png)	
			
If the sequence {s<sub>n</sub>} is convergent and lim <sub>n→∞</sub> s<sub>n</sub> = s exists as a real number, then the series ∑a<sub>n</sub> is called convergent and we write:
	
![](https://cdn.steemitimages.com/DQmVgh5fafXpRAYXSyFPavC2phx7ctLK6VxXJiZVGxGZ5SL/image.png)	
		
The number s is called the sum of the series. 
	
Otherwise, the series is call divergent.
	
---

Thus the sum of a series is the limit of the sequence of partial sums.

So when we write  ∑<sup>∞</sup><sub>n=1</sub> a<sub>n</sub> = s, we mean that by adding sufficiently many terms of the series we can get as close as we like to the number s.

Notice that:

![](https://cdn.steemitimages.com/DQme3KX8gp67yKecReYLB8DC8TSjihbc87KFe5FZheeBNYv/image.png)

Compare with the improper integral:

![](https://cdn.steemitimages.com/DQmWqrAqiZuA1gq8m5FJzc8bjtGhSkFcKTkUpJjUDCUec9T/image.png)

To find this integral, we integrate from 1 to t and then let t → ∞. 

For a series, we sum from 1 to n and then let n → ∞.

---

# Example 1: Geometric Series

An important example of an infinite series is the geometric series:

![](https://cdn.steemitimages.com/DQmVK6HeVpkJA6tKeYLKmpsQ8Cg1iNfq2coHAmBmgi2Rs3u/image.png)

Each term is obtained from the preceding one by multiplying it by the common ratio r.

Note that we have already considered the special case where a = 1/2 and r = 1/2 early in this video; i.e. 1/2 + 1/4 + 1/8  + … + 1/2<sup>n</sup>

If r = 1, then sn = a + a + … + a = na → +/- ∞. 

Since lim<sub>n→∞</sub> s<sub>n</sub> doesn't exist, the geometric series diverges in this case.

If r ≠ 1, we have:

![](https://cdn.steemitimages.com/DQmVTMADtwD4W2FvezneputKbDD1zmNRgg32NQzG1qcCo1o/image.png)

Note that by multiplying both sides by r we get:

![](https://cdn.steemitimages.com/DQmYpPC6brGZh6uC4Psu4aMnXbpnEm9QWZ1EmxgoXDZKMwn/image.png)

Subtracting these equations, we get:

![](https://cdn.steemitimages.com/DQmWpAvHQnwhn7WDnGNWmuhn71Rbc1VrTGh4fTTNZnhftR2/image.png)

If -1 < r < 1, recall from Example 10 of my video on Infinite Sequences that r<sup>n</sup> → 0 as n → ∞. 

https://peakd.com/mathematics/@mes/infinite-sequences-limits-squeeze-theorem-fibonacci-sequence-and-golden-ratio-more
	
>Retrieved: 18 June 2019
>Archive: http://archive.fo/p1No3

![](https://cdn.steemitimages.com/DQmNZ4vXxsgs1Kzx839LjeRSt1DKLTBVpvrYJVPU3pR3yD7/image.png)	

Thus, we have:

![](https://cdn.steemitimages.com/DQmYuGs1NFKUUTPuuNHSaVaMGjrfVYc7yKpPcg3Q4N4kjjB/image.png)

Thus when |r| < 1 the geometric series is convergent and its sum is a/(1-r).

If r ≤ -1 or r > 1, the sequence {r<sup>n</sup>} is divergent (also from the results of the previous video's Example 10), and thus by the above equation, the limit lim<sub>n→∞</sub> s<sub>n</sub> does not exist.

Therefore the geometric series diverges in those cases.

We summarize the results of Example 1 as follows.

---

## Summary of Example 1: Geometric Series

The geometric series:
	
![](https://cdn.steemitimages.com/DQmSaht3p3v8BmWnCJVGFiWnNV3ZYa79QSnKVfuQMA18Snw/image.png)	
		
is convergent if |r| < 1 and its sum is:
	
![](https://cdn.steemitimages.com/DQmaYQMLQUYWkz4jrNHMVUcavummmVXZqCj14HqzZXH8kKp/image.png)	
	
If |r| ≥ 1, the geometric series is divergent.
	
---

Note that in words, the sum of a convergent geometric series is:
	
First term / (1 - common ratio)
	
A geometric demonstration of the geometric series is shown below. 

![](https://cdn.steemitimages.com/DQmYWoW3JCv3cefaLqgAZkMqUmTYSV5e8wQQFaGRLvUCthe/image.png)	

If the triangles are constructed as shown and s is the sum of the series, then, by similar triangles ([http://youtu.be/gXcQEKVcesc](http://youtu.be/gXcQEKVcesc)), we get:

![](https://cdn.steemitimages.com/DQmRjyKzXRjih7a6EBZp8FEyU8CTWfLHzUQ8ccoDRqjwLNt/image.png)

---

## Example 2

Find the sum of the geometric series

5 - 10/3 + 20/9 - 40/27 + …
	
**Solution:**

The first term is a = 5 and the common ratio is r = - 2/3.

![](https://cdn.steemitimages.com/DQmS7iiYqJZy4nmy9ufVW7T3oNNJfr2jniqKCMXz25Eis3s/image.png)

Since |r| = 2/3 < 1, the series is convergent via Example 1 and its sum is:

![](https://cdn.steemitimages.com/DQmbZh5Apv4LUqmsiLUbwLkGDwgvmaKBhs4NfZM28NLFFt5/image.png)

What do we really mean when we say that the sum of the series in Example 2 is 3?

Of course, we can't literally add an infinite number of terms, one by one.

But, according to Definition 1, the total sum is the limit of the sequence of partial sums.

So, by taking the sum of sufficiently many terms, we can get as close as we like to the number 3.

The table shows the first ten partial sums sn and the graph shows how the sequence of partial sums approaches 3.

![](https://cdn.steemitimages.com/DQmRXc1fKNtPfQDavnTQZGhbZQwNADfeZvh3nDZtJ84mDR2/image.png)	
	
---

## Example 3

Is the following series convergent or divergent?

![](https://cdn.steemitimages.com/DQmbxXn58Rd9zhA2s2wpiCpvV4tHeJbEUQTQB8mGDg6mbPb/image.png)

**Solution:**

Let's rewrite the n-th term of the series in the form ar<sup>n-1</sup>:

![](https://cdn.steemitimages.com/DQmd7nW4qdcfKmh3MYzxGe2s6zHqX2MjAAyM7F8EvEzBiHB/image.png)

We recognize this series as a geometric series with a = 4 and r = 4/3. 

Since r > 1, the series diverges as per Example 1.

Note that another way to identify a and r is to write out the first few terms:

![](https://cdn.steemitimages.com/DQmP1ubCKLTSczvM6uKsnV2ZuvRXUCvhi3ox1NBGf4hQVvZ/image.png)

---

## Example 4

Write the number 2.3171717… as the ratio of integers.

**Solution:**

![](https://cdn.steemitimages.com/DQmdb6zoAr8rddYJR8QfrVjvRDFPG9bgZTs9EDTz3ShDfhE/image.png)

After the first term we have a geometric series with a = 17/10<sup>3</sup> and r = 1/10<sup>2</sup>.

Therefore:

![](https://cdn.steemitimages.com/DQmXPV9XwpsdCk7fA54qGRnXkLeUJBmPUVxuqLxmvN4Xsic/image.png)

---

## Example 5

Find the sum of the series:

![](https://cdn.steemitimages.com/DQmVhY6TDeJtgZzJ5PAhcQyutrL693fztSV4nk46axvckow/image.png)

**Solution:**

Notice that this series starts with n = 0 and so the first term is x<sup>0</sup> = 1.

Important note that with series, we adopt the convention that x<sup>0</sup> = 1 even when x = 0.
	
**MES Note:** Check out one of my first videos exploring the powers of 0 such as x<sup>0</sup> and 0<sup>0</sup>: [http://youtu.be/VzFUDiLzRiE](http://youtu.be/VzFUDiLzRiE)

Thus: 

![](https://cdn.steemitimages.com/DQmcT5ZhTYF6zr3N3EZsRqcpecQTNtf4PMxeaSpyw6gsVMD/image.png)

This is a geometric series with a = 1 and r = x.

Since |r| = |x| < 1, it converges and from Example 1 gives:

![](https://cdn.steemitimages.com/DQmPorsJUvWzCN3siNgmUL831RrsL3jo7WKrvy8FdSsVWXd/image.png)

---

## Example 6: Telescoping Sum

Show that the following series is convergent and find its sum.

![](https://cdn.steemitimages.com/DQmaJ4eT5FumE7BZwJPDVBh3rUXwpgf8RsAqJ9PZ6u8eUzD/image.png)

**Solution:**

This is not a geometric series, so we go back to the definition of a convergent series and compute the partial sums.

![](https://cdn.steemitimages.com/DQmWP7nLPAZgnrtkgNhuDYvnMLFZPV7xRCrhAjz5Bd1PCPX/image.png)

We can simplify this expression if we use partial fraction decomposition (see my earlier videos: [https://youtu.be/bqf42x6nZoo](https://youtu.be/bqf42x6nZoo).

![](https://cdn.steemitimages.com/DQmZ4xLRS9e5zwKywhLBJSFiamdT3mNQ18G1Q8udD4eA75N/image.png)

Thus we have:

![](https://cdn.steemitimages.com/DQmXJ8bwh44oHb63koek5NVzS1RR2Y514PftdNzDwwTGWJh/image.png)

Notice that the terms cancel in pairs.

This is an example of a telescoping sum: Because of all the cancellations, the sum collapses (like a pirate's collapsing telescope) into just two terms.

http://www.arsmachina.com/rosstele.htm

>Retrieved: 18 June 2019
>Archive: http://archive.fo/wrln3

![](https://cdn.steemitimages.com/DQmX7L1ksFUuoCAF74pKkX8pwePxsrv4QPyhsPEP8DVAFq9/image.png)	
	
Thus we have:

![](https://cdn.steemitimages.com/DQme4M3c9z7UQ3ikrpR7hte8mpRmpJ8S4pBJP1j1PoazjcR/image.png)

Therefore the given series is convergent and: 

![](https://cdn.steemitimages.com/DQmSTmbRQV5vXdWcyFKj7ED3yyXdYtv9Pf6wjZk8e9YT8US/image.png)

The following figure below illustrates Example 6 by showing the graphs of the sequence of terms a<sub>n</sub> = 1/[n(n+1)] and the sequence {s<sub>n</sub>} of partial sums.

Notice that a<sub>n</sub> → 0 as s<sub>n</sub> → 1.

![](https://cdn.steemitimages.com/DQmb9exHcQZLXw4zYtqtu8TgMtGApRYbaFunQwxMAjCveVB/image.png)	

At the end of this video I go over two exercises on two geometric interpretations of Example 6.

---

# Example 7

Show that the harmonic series is divergent.

![](https://cdn.steemitimages.com/DQmVeXdv7j6UwYAMTmXjwXnRBXVfVDFEgupUYvyg4xow86i/image.png)

**Solution:**

For this particular series it's convenient to consider the partial sums s<sub>2</sub> , s<sub>4</sub> , s<sub>8</sub> , s<sub>16</sub> , s<sub>32</sub> , … and show that they become large.

![](https://cdn.steemitimages.com/DQmeR2YUXtux1VbUXFQR9DbBhPoMBUyAczeBXRrsoApVw7t/image.png)

This shows that:

![](https://cdn.steemitimages.com/DQmT8TYwCboDZnzuKmRwuJtYX8WwKiLtLvp9t9hhbxYGjJH/image.png)


Thus {s<sub>n</sub>} is divergent and therefore the harmonic series diverges. 

Note that this method of showing that the harmonic series diverges, according to my calculus book, is due to the French scholar Nicole Oresme (1323-1382).

---

# Theorem 1

If the following series is convergent:
	
![](https://cdn.steemitimages.com/DQmVQ4BjKoNWJpvenBqJYpWL2nTAzfMekWkuEmQjN5HTV4j/image.png)	
	
Then:
	
![](https://cdn.steemitimages.com/DQmeRqT38WN5gnYUeMQeb4wEz8NLUJNkaGkgNPqG3BbNXiH/image.png)	
		
**Proof:**

![](https://cdn.steemitimages.com/DQmcxnNZw7HvZnYBx4AXP8pkrUvamXDqNoHXbydwuLVmBZU/image.png)

Since ∑a<sub>n</sub> is convergent, the sequence of partial sums {s<sub>n</sub>} is also convergent.

Let lim <sub>n→∞</sub>  s<sub>n</sub> = s.

Since n - 1 → ∞ as n → ∞, we also have lim<sub>n→∞</sub> s<sub>n-1</sub> = s.

Therefore:

![](https://cdn.steemitimages.com/DQmfNPKGKuRUGYdwwrCyhedPT69FvcByvoa5gPXND5G5FF9/image.png)

**Note 1:**

- With any series ∑ a<sub>n</sub> we associate two sequences: the sequence {s<sub>n</sub>} of its partial sums and the sequence {a<sub>n</sub>} of its terms.

- If ∑ a<sub>n</sub> is convergent, then the limit of the sequence {s<sub>n</sub>} is s (the sum of the series) and, as Theorem 1 asserts, the limit of the sequence {a<sub>n</sub>} is 0.
	
**Note 2:**

- The converse of Theorem 1 is not true in general. 
	
- If lim <sub>n→∞</sub> a<sub>n</sub> = 0, we cannot conclude that ∑a<sub>n</sub> is convergent.
	
- Observe that for the harmonic series ∑1/n we have a<sub>n</sub> = 1/n → 0 as n → ∞, but we showed in Example 7 that the harmonic sequence ∑1/n is divergent.
	
---

## The Test for Divergence

If:
	
![](https://cdn.steemitimages.com/DQmaFXFetbWHfb2YQpfsrSxkfnZeCvHQkQzux9rRu43s9E8/image.png)	
	
does not exist or if:
	
![](https://cdn.steemitimages.com/DQmVRzvJTFvzDsGDxvq38ZsJKU3sSCJVHi5W8ax5MuWoevg/image.png)	
	
then the series:
	
![](https://cdn.steemitimages.com/DQmQhDyq3Rz1bCQtXvLEN8BdGuHcgvdnHDfeE4Yvnjy3jgU/image.png)	
		
is divergent.
	
---

The Test for Divergence follows from Theorem 1 because, if the series is not divergent, then it is convergent, and so lim<sub>n→∞</sub> a<sub>n</sub> = 0.

---

## Example 8

Show that the following series diverges:

![](https://cdn.steemitimages.com/DQmU2cxKVjwzPCriwLtFHZWuhFHwGYkjKCRxRe9v76VokjU/image.png)

**Solution:**

![](https://cdn.steemitimages.com/DQmUFE9aApbMfWRkaeVcN7sYHaunoNKFzfz6BFtxWr1mXsp/image.png)


So the series diverges by the Test for Divergence; i.e. the sum of the terms keeps getting larger since the terms are not going to 0.

**Note 3:**

- If we find the lim <sub>n→∞</sub>  a<sub>n</sub> ≠ 0, we know that ∑a<sub>n</sub> is divergent.
	
- If we find that lim <sub>n→∞</sub>  a<sub>n</sub> = 0, we know nothing about the convergence or divergence of ∑ a<sub>n</sub>.
	
- Remember the warning in Note 2: If lim<sub>n→∞</sub>  a<sub>n</sub> = 0, the series ∑a<sub>n</sub>  might converge or it might diverge.

---

# Theorem 2

If ∑a<sub>n</sub>  and ∑b<sub>n</sub>  are convergent series, then so are the series ∑ ca<sub>n</sub> (where c is a constant), ∑(a<sub>n</sub> + b<sub>n</sub> ), and ∑(a<sub>n</sub> - b<sub>n</sub> ), and
	
![](https://cdn.steemitimages.com/DQmQUApGxebM8iXb8S3xYpdwodV5Fsn3q3zKGVCppcCC6M1/image.png)	
	
---

These properties of convergent series follow from the corresponding Limit Laws for Sequences from my earlier video on Infinite Sequences. 

For instance, here is how part (ii) of Theorem 2 is proved:

Let:

![](https://cdn.steemitimages.com/DQmaqDJnUC6XuPTqYpjzxYzyKPEF5tDpP3mpTncRvVGrtg6/image.png)

The n-th partial sum for the series ∑(a<sub>n</sub> + b<sub>n</sub> ) is:

![](https://cdn.steemitimages.com/DQmRrNxpPsXmQh2jEWLp4Vw1Lfw8XDPBtCwEwKsFhepgAbt/image.png)

And, taking the limit and breaking the sum into two parts, we have:

![](https://cdn.steemitimages.com/DQmYDcMEaE1oZ2QncWVryJcFhbMYqQ22M4Jv9W61Nuz8RNA/image.png)

Therefore ∑(a<sub>n</sub> + b<sub>n</sub> ) is convergent and its sum is:

![](https://cdn.steemitimages.com/DQmUT96nBiQnQ5uSaifBpKxVmMfc5vxe8y194GMV4tAnXLT/image.png)

---

## Example 9

Find the sum of the series:

![](https://cdn.steemitimages.com/DQmNQ8dvV6jBF9zV9sfuKACzxe1zwRbfBLUAWpdv63Zb4qi/image.png)

**Solution:**

The series ∑ 1/2<sup>n</sup> is a geometric series with a = 1/2 and r = 1/2, so:

![](https://cdn.steemitimages.com/DQmRhmG5Y6egBEU5FnY8RrRKey5cPs1fiMpzXXC4VUB2eAF/image.png)

In Example 6 we found that:

![](https://cdn.steemitimages.com/DQmXTjeWZ9axhs6sGjCo9KvkbHxxEWDSa7RefXqrnDSMib3/image.png)

So, by Theorem 2, the given series is convergent and:

![](https://cdn.steemitimages.com/DQmX1KPA9vaLuxVWnmNsgvSEdzjik1MqovPfncR5LvCh3kK/image.png)

**Note 4:**

- A finite number of terms doesn't affect the convergence or divergence of a series.
	
For instance, suppose that we were able to show that the following series is convergent:
	
![](https://cdn.steemitimages.com/DQmXbXnvyWrU6ttyUVw3qXReCfmoC9LC7YminT3kNTea9dy/image.png)	
	
Since:
	
![](https://cdn.steemitimages.com/DQmZBnbmzgBmANg7hmWdAZHickWy6Q9vyTtGqDyfMwzDcWv/image.png)	
		
it follows that the entire series ∑<sup>∞</sup><sub>n=1</sub> n/(n<sup>3</sup> + 1) is convergent.
	
Similarly, if it is known that the series ∑<sup>∞</sup><sub>n=N+1</sub> a<sub>n</sub> converges, then the full series:
	
![](https://cdn.steemitimages.com/DQmfR2ngNZV1YkkGu5YaoFjpow1mRikzncom5FUWmMGGDhw/image.png)	
		
is also convergent.
	
---
	
# End of Chapter Exercises

## Exercise 1

Graph the curves y = x<sup>n</sup>, 0 ≤ x ≤ 1, for n = 0, 1, 2, 3, 4, … on a common screen.

By finding the areas between successive curves, give a geometric demonstration of the fact, shown in Example 6, that: 

![](https://cdn.steemitimages.com/DQmXywjWZkDJyz7PWpVgsJySknGWP2NKnRq8CVyM5R9j2in/image.png)

**Solution:**

Graphing the curves using the amazing Desmos graphing calculator reveals that the total area between the curves from x = 0 to x = 1 approaches the unit square of area 1.

https://www.desmos.com/calculator/ml00mwrvpi

Retrieved: 20 June 2019
Archive: Not Available

![](https://cdn.steemitimages.com/DQmeb3czCncH8cq2UkybZcTLRZFkSWvvXoQPtRu5EwTght5/image.png)	

The area between successive curves y = x<sup>n-1</sup> and y = x<sup>n</sup> for 0 ≤ x ≤ 1 is:

![](https://cdn.steemitimages.com/DQmRYLvE2EqNEpd3kinx9tFaPGR9KxHURvb9jReb1mgXWLj/image.png)

We can see from the above diagram that as n → ∞, the sum of the areas between the successive curves approaches the area of the unit square, that is 1; thus:

![](https://cdn.steemitimages.com/DQmYYieHuZkqA3j6RaBP1VMua3XKMkCM71bdu4WCfXgyfsd/image.png)

---

## Exercise 2

The below figure shows two circles C and D of radius 1 that touch at P.

T is a common tangent line; C1 is the circle that touches C, D, and T; C<sub>2</sub> is the circle that touches C, D, and C<sub>1</sub>; C<sub>3</sub> is the circle that touches C, D, and C<sub>2</sub>. 

This procedure can be continued indefinitely and produces an infinite sequence of circles {C<sub>n</sub>}. 

Find an expression for the diameter of C<sub>n</sub> and thus provide another geometric demonstration of Example 6. 

Note that the sum of the diameters of the inner circles are approaching the radius of the larger circles which is equal to 1.
	
![](https://cdn.steemitimages.com/DQmVsb7wAYY4b8qgeEhfyqLh4HCj28qHUye2GkLJxfJCKgu/image.png)	
	
**Solution:**

Let d<sub>n</sub> be the diameter of C<sub>n</sub>.

We draw lines form the centers of C<sub>i</sub> to the center of D (or C), and using the Pythagorean Theorem, we can write:

![](https://cdn.steemitimages.com/DQmQie3uLMKmciyRrf8KwfPVDf9T3JwqUhq989vQ81sszcr/image.png)

Recall Difference of Squares ([http://youtu.be/qFdohskRQB0](http://youtu.be/qFdohskRQB0)):

![](https://cdn.steemitimages.com/DQmPWsV1c4BaGyh294ak8mPVjJcBs2bcSjtsSF7tAVwrtEM/image.png)

Thus we have: 

![](https://cdn.steemitimages.com/DQmRmn4HCqZtaiC3u2ocwrE77EdkRDxUagxP3SaR6GVYLSo/image.png)

Similarly for the second circle:

![](https://cdn.steemitimages.com/DQmYjDTFGMdBUqRkh9d6rmkz18zcQmXcGC6EcQj5pJXKRkx/image.png)

Likewise for the third circle, we will get:

![](https://cdn.steemitimages.com/DQmbetKcgCE25BfN6VtwkCb8oUYnfs164MJRwSrvXnX6rLb/image.png)

Thus, in general we have:

![](https://cdn.steemitimages.com/DQmRbdtP6ZqAwH2iksJJ8UPEwPXMNWuP1NUy5v1ZQcDGmoU/image.png)

If we actually calculate d<sub>2</sub> and d<sub>3</sub> from the formulas above, we find that they are:

![](https://cdn.steemitimages.com/DQmcKHhBE1bcRT4s6bQmmpuxeKjna9aatjknQh8DybA8YqW/image.png)

Note that:

![](https://cdn.steemitimages.com/DQmVtenANNi5pHVRmwWstb6AEf518b2rwVhdMzpK5KLvi7H/image.png)

Thus we suspect that in general:

![](https://cdn.steemitimages.com/DQmQb5Mbhd3YFxVwfmAft8KQva9cr7SBFx9f8YN2t1zbRUr/image.png)

To prove this, we use mathematical induction ([http://youtu.be/WdIr_onvUtE](http://youtu.be/WdIr_onvUtE)):

Assume that for all k ≤ n (and recall from the earlier partial fractions decomposition):

![](https://cdn.steemitimages.com/DQmQdoR6pwek3tSqiGJcU9dNw9nWzsogf7Tr5sRfckyrGDT/image.png)

Then (and utilizing the telescoping sum from Example 6 as well):

![](https://cdn.steemitimages.com/DQmcLHZSuWNSJBJJUWVUPdqysk8P3EyfhYYnCp8GKbFk1bm/image.png)

Substituting this into our formula for d<sub>k+1</sub>, we get:

![](https://cdn.steemitimages.com/DQmeG3VyKneakjeWtdndEsS9FBdRCpo46AeptPdmGTK9aZj/image.png)

Thus, the induction is complete since d<sub>k+1</sub> is true whenever d<sub>k</sub> is true.

Now, we observe that the partial sums ∑<sup>n</sup><sub>i=1</sub> d<sub>i</sub> of the diameters of the circles approach 1 (i.e. the radius of the larger circles) as n → ∞, that is:

![](https://cdn.steemitimages.com/DQma8eyhpmErW1tyR4NCRtzg3wKK74ivEJitQrqzwbxn8EB/image.png)

Which is what we wanted to prove.

---

# Sections Playlist & Thumbnails 

[Sections playlist](https://www.youtube.com/playlist?list=PLai3U8-WIK0FfxN_I9trdgSnWtJS-6wK1) - [Sequences and Series playlist](https://www.youtube.com/playlist?list=PLai3U8-WIK0EXHAJ3vRg0T_kKEyPah1Lz) - [MES Links](https://mes.fm/links)

## Infinite Series: Definition, Examples, Geometric Series, Harmonic Series, Telescoping Sum + MORE

▶️ [Watch on 3Speak](https://3speak.tv/watch?v=mes/udbkpeeh) - [YouTube](https://youtu.be/mgbbAdTcUG8) - [Odysee](https://odysee.com/@mes:8/Infinite-Series-Definition-Examples-Geometric-More:0) - [BitChute](https://www.bitchute.com/video/vQVZLk3jy52L/) - [Rumble](https://rumble.com/v20tlmu-infinite-series-definition-examples-geometric-series-harmonic-series-telesc.html) - [PDF notes](https://1drv.ms/b/s!As32ynv0LoaIh8gxUmX71Fk9dZ5_wg) - [Excel File](https://1drv.ms/x/s!As32ynv0LoaIh8gwtUIvFFz4HKE0DA) - [Playlist](https://www.youtube.com/playlist?list=PLai3U8-WIK0HUgfK34Voi6BvrNqt4X4BV) - [Hive Notes](https://peakd.com/mathematics/@mes/infinite-series-definition-examples-geometric-series-harmonics-series-telescoping-sum-more)

![Infinite Series.jpeg](https://cdn.steemitimages.com/DQmQdvWsD465L5NE55PmEQQyacRniVmA11fC1dKsMpMYpkR/Infinite%20Series.jpeg)

---

## Definition and Notation of Infinite Series

[3Speak](https://3speak.tv/watch?v=mes/2957acdd) - [YouTube](https://youtu.be/Lfj8K27y31o) - [Telegram](https://t.me/meslinks/34710) - [Summary](https://inleo.io/threads/view/mes/re-leothreads-cytxwfsu)

![1 Infinite Series Definition.png](https://files.peakd.com/file/peakd-hive/mes/23tcNhnr5SXvKy9sTKErwSsJqbg3xmHGcNYLDwEpMxbDVo2ynqKEZ2d7EFXP5cHMMpsRe.png)

## Geometric Series: Deriving the Sum using an Ingenious Method (and via Similar Triangles)

[3Speak](https://3speak.tv/watch?v=mes/in-this-video-i-go-over-the-544) - [YouTube](https://youtu.be/TgGGibaJ1jU) - [Telegram](https://t.me/meslinks/34953)

![2 Geometric Series.png](https://images.hive.blog/DQmNMLAPBWqY25aQiZSii9pkhKSFG42eSjv9thKpoyJtEDC/image)

## Examples on Identifying Geometric Series and Determining if it Converges or Diverges

[3Speak](https://3speak.tv/watch?v=mes/in-this-video-i-go-over-two-89) - [YouTube](https://youtu.be/2sZTUNefFH4) - [Telegram](https://t.me/meslinks/34979)

![3 Geometric Series Examples.png](https://images.hive.blog/DQmbzYk1JE8gXYfabKPKGUjqdgy1ukndHZUosTXB3jbkpEQ/image)

## Converting the number 2.3171717... into the fraction 1147/495 via the Geometric Series

[3Speak](https://3speak.tv/watch?v=mes/converting-the-number-23171-240) - [YouTube](https://youtu.be/23aVqmDWFak) - [Telegram](https://t.me/meslinks/35004)

![3 Geometric Series Examples.png](https://images.hive.blog/DQmbzYk1JE8gXYfabKPKGUjqdgy1ukndHZUosTXB3jbkpEQ/image)

## Geometric Series: Sum of x^n series = 1/(1 - x) if |x| is less than 1

[3Speak](https://3speak.tv/watch?v=mes/geometric-series-sum-of-xn-634) - [YouTube](https://youtu.be/_O8-FooyFwA) - [Telegram](https://t.me/meslinks/35024)

![5 x^n series.png](https://files.peakd.com/file/peakd-hive/mes/23tmmf7kiuQmyNJvLA9wb9U52upsBXSWpBvhd5zwHcnu3wEQh3UNAWEmGkD8ZGE9YhAuy.png)

## Telescoping Sum: All the terms of this series cancel out except for the first and last term

[3Speak](https://3speak.tv/watch?v=mes/telescoping-sum-all-the-ter-829) - [YouTube](https://youtu.be/JsBRLONmU2I) - [Telegram](https://t.me/meslinks/35050)

![6 Telescoping Sum.png](https://images.3speak.tv/images/1781999197279-90a7804b42fabe6c.webp)

## Harmonic Series: Proving it diverges via an ingenious method

[3Speak](https://3speak.tv/watch?v=mes/harmonic-series-proving-it-384) - [YouTube](https://youtu.be/E5ZANgXu4qs) - [Telegram](https://t.me/meslinks/35070)

![7 Harmonic Series.png](https://files.peakd.com/file/peakd-hive/mes/23twA2Y16nmPGZKk6QZqQnpaRuuwZyDbkBCc1QJkTWh7Ju3EH4bW1VecmhivFzM7XY496.png)

## Theorem 1 and the Test for the Divergence of Infinite Series

[3Speak](https://3speak.tv/watch?v=mes/theorem-1-and-the-test-for-438) - [YouTube](https://youtu.be/Ux9ky3RfVZA) - [Telegram](https://t.me/meslinks/35079)

![8 Divergence Test.png](https://images.3speak.tv/images/1782487305357-9d1c832a0a8a9c41.webp)

## Theorem 2: Series of Sums is equal to Sum of Series

[3Speak](https://3speak.tv/watch?v=mes/theorem-2-series-of-sums-is-21) - [YouTube](https://youtu.be/f15zo8PSAF8) - [Telegram](https://t.me/meslinks/35095)

![9 Theorem 2 Adding Series.png](https://files.peakd.com/file/peakd-hive/mes/23sxp4JY29Saa3EHVWGMVWeAvLiVLqRhCMzV4r1iikP99bFnk1UmdNR1PzFRZrEmNYGHN.png)

## Exercise 1: Sum of differences between curves y = x^n as an infinite series

[3Speak](https://3speak.tv/watch?v=mes/exercise-1-sum-of-differenc-249) - [YouTube](https://youtu.be/-FosUAKjO5g) - [Telegram](https://t.me/meslinks/35247)

![10 Exercise 1.png](https://images.3speak.tv/images/1784926386434-6e3e5e13215044da.webp)

## Exercise 2: Infinite sequence of circles

[3Speak](https://3speak.tv/watch?v=mes/exercise-2-infinite-sequenc-422) - [YouTube](https://youtu.be/1h-Nzt5o1p8) - [Telegram](https://t.me/meslinks/35268)

![11 Exercise 2.png](https://images.3speak.tv/images/1785360094031-0ad9f12cd72678d0.webp)

---

### MES Links: https://mes.fm/links

---