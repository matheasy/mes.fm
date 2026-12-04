https://youtu.be/geCSM3vm6eI

In this video, I go over further into Infinite Sequences and Series and this time look at The Integral Test and Estimating Sums. Often times it is not easy or even possible to formulate a simple function for the n-th partial sum, thus making it very difficult to directly compute the total sum of the series. Thus, other methods are required to first determine if a given series will converge or diverge but without having to do deal directly with the series. I go over one such method, The Integral Test, which geometrically shows that if a series can be written as a function of x and it is decreasing and continuous as x gets large, then the divergence or convergence of the integral of the function itself (i.e. the area under the curve) correlates to the divergence or convergence of the series. A similar approach is shown for estimating the value of a convergent sum and involves considering the minimum and maximum bounds of the remainder in terms of the area or integral of the function as well. This is another in-depth dive into infinite sequences and series so hope you enjoy!

▶️ Watch on 3Speak - [YouTube](https://youtu.be/geCSM3vm6eI) -  [Odysee](https://odysee.com/@mes:8/infinite-sequences-and-series-the:9) - [BitChute](https://www.bitchute.com/video/4e41L1QWqvI5/) - [Rumble](https://rumble.com/v1znbb8-infinite-sequences-and-series-the-integral-test-and-estimate-of-sums.html) - [PDF Notes](https://1drv.ms/b/s!As32ynv0LoaIh-81BgKD2GACAGwsDA) - [Excel File](https://1drv.ms/x/s!As32ynv0LoaIh-wyl_SMrkmlNx1E2Q) - [Notes](https://peakd.com/mathematics/@mes/infinite-sequences-and-series-the-integral-test-and-estimate-of-sums) - [Playlist](https://www.youtube.com/playlist?list=PLTXCLnbwZspA) - [Sequences and Series](https://www.youtube.com/playlist?list=PLai3U8-WIK0EXHAJ3vRg0T_kKEyPah1Lz) - [MES Links](https://mes.fm/links)

![The Integral Test and Estimates of Sums.jpeg](https://cdn.steemitimages.com/DQmNvQkR5NzCrZyRTbNPWUxjuDep93hAi9EY6jPDMyGDFuw/The%20Integral%20Test%20and%20Estimates%20of%20Sums.jpeg)

#math #calculus #series #integraltest #education

### Timestamps

The topics and sections covered in this video are listed below with their timestamps:

1. @ 1:30 - Introduction to The Integral Test and Estimate of Sums
2.  @ 22:20 - The Integral Test
    - @ 27:39 - Example 1
    - @ 37:20 - Example 2: P-Series
      -  @44:06 - Theorem 1: P-Series
    - @44:35 - Example 3
    - @ 46:56 - Example 4
3. @ 1:00:27 - Estimating the Sum of a Series
    - @ 1:06:46 - Theorem 2: Remainder Estimate for the Integral Test
    - @1:08:58 - Example 5
    - @1:20:12 - Theorem 3
    - @ 1:21:59 - Example 6
4. @ 1:29:31 - Proof of the Integral Test

---

### View Video Notes Below!

---

>- [MES Links](https://mes.fm/links) - [Donate](https://mes.fm/donate) - [Telegram](https://t.me/meslinks) -  [MES Truth](https://www.youtube.com/@mestruth) - [Hive blockchain tutorial](https://peakd.com/hive-181335/@mes/tdvxnmej) - [Video playback speed tutorial](https://peakd.com/video/@mes/play-videos-at-faster-or-slower-speeds-on-any-website) - [Where Did the Towers Go? by Dr. Judy Wood](http://wheredidthetowersgo.com) + MANY more links…
>- **Reuse of my videos:** Feel free to make use of / re-upload / monetize my videos as long as you provide a **link** to the original video.
>- **Fight back against censorship:** Bookmark sites/channels/accounts and check periodically. - [Archive webpages](https://chrome.google.com/webstore/detail/archive-page/gcaimhkfmliahedmeklebabdgagipbia) - [ArcHive](https://dhenz14.github.io/archive/index.html)

---

# The Integral Test and Estimate of Sums

## Topics to Cover

1. Introduction to The Integral Test and Estimate of Sums
2. The Integral Test
    - Example 1
    - Example 2: P-Series
      - Theorem 1: P-Series
    - Example 3
    - Example 4
3. Estimating the Sum of a Series
    - Theorem 2: Remainder Estimate for the Integral Test
    - Example 5
    - Theorem 3
    - Example 6
4. Proof of the Integral Test

# Introduction to The Integral Test and Estimate of Sums

In general, it is difficult to find the exact sum of a series.

We were able to accomplish this for geometric series and the series ∑1/[n(n+1)] because in each of those cases we could find a simple formula for the n-th partial sum s<sub>n</sub>. 

But usually it isn't easy to compute lim <sub>n→∞</sub> s<sub>n</sub>.

Therefore, in the next few sections, we develop several tests that enable us to determine whether a series is convergent or divergent without explicitly finding its sum.

In some cases, however, our methods will enable us to find good estimates of the sum.

Our first test involves improper integrals.

We begin by investigating the series whose terms are the reciprocals (i.e. multiplicative inverse; for example: 1/2 is a reciprocal of 2 since 1/2*2 = 1) of the squares of the positive integers: 

![](https://cdn.steemitimages.com/DQmPh8pXFXqGd9oRgTAyN2yqtVfDoW7S4We7rmx8JKkjmG7/image.png)

There's no simple formula for the sum s<sub>n</sub> of the first n terms, but the computer-generated table of values given below suggests that the partial sums are approaching a number near 1.64 as n→∞ and so it looks as if the series is convergent.

**MES Note:** The Excel file in the link below will be used throughout this document so make sure to download it and play around with it!

https://1drv.ms/x/s!As32ynv0LoaIh-wyZOENWgjV1cKeLA

>Retrieved: 25 June 2019
>Archive: Not Available
	
![](https://cdn.steemitimages.com/DQmcG6AnQ9Zvf6ZNYnQ3phnDf9sywwztevKd3FzQnAwTyom/image.png)	
	
We can confirm this impression with a geometric argument.

The figure below shows that the curve y = 1/x<sup>2</sup> and rectangles that lie below the curve.

![](https://cdn.steemitimages.com/DQmUWQLwK2h7bzVpV7QE27VL7eQVMC26MwZ74ENGQm1W5Yq/image.png)

The base of each rectangle is an interval of length 1; the height is equal to the value of the function y = 1/x<sup>2</sup> at the right endpoint of the interval.

So the sum of the areas of the rectangles is:

![](https://cdn.steemitimages.com/DQmV4G8Xz3vVS1GWkpjoXTK1Aigh9uprSSyPP4Di1wVg4B5/image.png)

If we exclude the first rectangle (since f(x) goes to ∞ as x → 0), the total area of the remaining rectangles is smaller than the area under the curve y = 1/x<sup>2</sup> for x ≥ 1, which is the value of the integral ∫<sup>∞</sup><sub>1</sub> 1/x<sup>2</sup> dx.

Recall in my earlier video on improper integrals that this improper integral is convergent and has a value 1: 

https://peakd.com/mathematics/@mes/improper-integrals-type-1-infinite-intervals

>Retrieved: 25 June 2019
>Archive: http://archive.fo/HznuB

![](https://cdn.steemitimages.com/DQmNYfCaUqbw2fZDSRd2tUheakK47paWEsu9qchXNsBsRgm/image.png)	

So the picture shows that all the partial sums (including the first rectangle) are less than:

![](https://cdn.steemitimages.com/DQmXJkQeFq3q12FfTRmvTTUStntkWsc99sHj8hCDoQ4UjH4/image.png)

Thus the partial sums are bounded.

We also know that the partial sums are increasing (because all the terms are positive).

Therefore the partial sums converge (by the Monotonic Sequence Theorem) and so the series is convergent.

Thus the sum of the series (the limit of the partial sums) is also less than 2:

![](https://cdn.steemitimages.com/DQmPWKUgF5VexVXhjkCK5ErQ2KncSkJyt4P2rVkq8Rq5qDe/image.png)

Recall the Monotonic Sequence Theorem from my earlier video on Infinite Sequences.

https://peakd.com/mathematics/@mes/infinite-sequences-limits-squeeze-theorem-fibonacci-sequence-and-golden-ratio-more

>Retrieved: 25 June 2019
>Archive: Not Available
	
![](https://cdn.steemitimages.com/DQmYgx4zgYGjMrsVZGDz787a5wd6WBY6u32qrudbLcX9yoe/image.png)	

>Essentially, if a sequence is always increases (or decreasing), hence monotonic, and is bounded above (or below) then it will approach a number or limit L ≤ M (or L ≥ m if the sequence is decreasing).

![](https://cdn.steemitimages.com/DQmab68shNnScAXi8L6MHA27HGUKpU3mRu7eCDnZ1xkittW/image.png)
		
Note that the exact sum of this series was found by the Swiss mathematician Leonhard Euler (1707-1783) to be π<sup>2</sup>/6, but the proof of this fact is quite difficult so I will have to prove it in a later video.

---

Now let's look at the series:

![](https://cdn.steemitimages.com/DQmYmYtm5AR2PjTBBxEMXrZVtdZ9WstP4XUNDzXZuY3DzbJ/image.png)

The table of values of s<sub>n</sub> suggests that the partial sums aren't approaching a finite number, so we suspect that the given series may be divergent.

![](https://cdn.steemitimages.com/DQmYFPQjb7aw5jiCbjr3Zrvzn51kGnLeF5Xt7o7WtGu1H3G/image.png)	

Again we use a picture for confirmation.

The below figure shows the curve y = 1/x<sup>1/2</sup>, but this time we use rectangles whose tops lie above the curve.

![](https://cdn.steemitimages.com/DQmSm6tSLF1Qjpzr95jNChf6zhgEBTn2WA6rb1iM6gy7Hcd/image.png)

The base of each rectangle is an interval of length 1.

The height is equal to the value of the function y = 1/x<sup>1/2</sup> at the left endpoint of the interval.

So the sum of the areas of all the rectangles is:

![](https://cdn.steemitimages.com/DQmQtJ184ms4JnQnHjSwuWzGWjqShKJRbx9sTAZ2UAw4SnV/image.png)

This total area is greater than the area under the curve y = 1/x<sup>1/2</sup> for x ≥ 1, which is equal to the integral:

![](https://cdn.steemitimages.com/DQmS5CEMgTcU9JZE98mXPgvokWdRe4xgDhBHuZezV8VZEZ4/image.png)

But we know from my earlier video that this improper integral is divergent.

https://peakd.com/mathematics/@mes/improper-integrals-example-4-1-x-p

>Retrieved: 14 July 2019
>Archive: http://archive.fo/YHnXJ
	
![](https://cdn.steemitimages.com/DQmTFfwC3qs8Yk7UKjvqkzkLiRShSmyao9ZKGZPQuZsyman/image.png)	
	
In other words, the area under the curve is infinite.

So the sum of the series must be infinite; that is, the series is divergent.

The same sort of geometric reasoning that we used for these two series can be used to prove the following test; the proof is given at the end of this section.

---

# The Integral Test

Suppose f is a continuous, positive, decreasing function on [1, ∞) and let an = f(n).

Then the series ∑<sup>∞</sup><sub>n=1</sub> a<sub>n</sub> is convergent if and only if the improper integral:

![](https://cdn.steemitimages.com/DQmTo9LNVPQepTvUeCXTZ7jKK22bRZqyPWwjzKj9PEEQyRd/image.png)

is convergent.

In other words:

(i) If ∫<sub>1</sub><sup>∞</sup> f(x) dx is convergent, then ∑<sup>∞</sup><sub>n=1</sub> a<sub>n</sub> is convergent.
	
(ii) If ∫<sub>1</sub><sup>∞</sup> f(x) dx is divergent, then ∑<sup>∞</sup><sub>n=1</sub> a<sub>n</sub> is divergent. 
	
---

Note that when we use the Integral Test, it is not necessary to start the series or the integral at n = 1. 

For instance, in testing the series:

![](https://cdn.steemitimages.com/DQmcHk5iQKGQRwbMoRkSJaKh4dZrGbBC2U7rJDhbNyWe2SW/image.png)

Also, it is not necessary that f be always decreasing.

What is important is that f be ultimately decreasing, that is, decreasing for x larger than some number N.

Then ∑<sup>∞</sup><sub>n=N</sub> a<sub>n</sub> is convergent, so ∑<sup>∞</sup><sub>n=1</sub> a<sub>n</sub> is convergent by Note 4 in my previous video on Infinite Series.

https://peakd.com/mathematics/@mes/infinite-series-definition-examples-geometric-series-harmonics-series-telescoping-sum-more

>Retrieved: 14 July 2019
>Archive: Not Available
	
![](https://cdn.steemitimages.com/DQmaNmHuXU47kxVk64jRqqvmBU2RUkdYWb22M3icPQ2tooU/image.png)	
	
---

## Example 1

Test the following series for convergence or divergence.

![](https://cdn.steemitimages.com/DQmNMwMKWtN6q3FuFYyr9iScg9Rwd5v6qtjkgE4Bg6ELcJ1/image.png)

**Solution:**

The function f(x) = 1/(x<sup>2</sup> + 1) is continuous, positive, and decreasing on [1, ∞) so we use the Integral Test:

![](https://cdn.steemitimages.com/DQmcyzyGT916KM5Buhf9zUroSTPZQj7efxMA4cxCBTfM3Da/image.png)

Recall that the derivative of tan<sup>-1</sup>x from my earlier video:

[https://youtu.be/q9jdOiQ7pZY](https://youtu.be/q9jdOiQ7pZY)

>Retrieved: 16 July 2019
>Archive: http://archive.fo/c5VBV

![](https://cdn.steemitimages.com/DQmbZUygt2LvF8PEhD9uVbTSXixDSHAgT4cEESvqWJbdQ4r/image.png)

![](https://cdn.steemitimages.com/DQmWJZog8NCQDC2U9S6XhCzkkRRZ1GdYKUuUrpcVQ4i5S3h/image.png)

![](https://cdn.steemitimages.com/DQmSyCaT2TiwxHB46ab9xcJki4QE94ewpa7npBYaQ1hRRSt/image.png)

Thus ∫<sub>1</sub><sup>∞</sup> 1/(x<sup>2</sup> + 1) dx is a convergent integral and so, by the Integral Test, the series ∑ 1/(n<sup>2</sup> + 1) is convergent.

---

## Example 2: P-Series

For what values of p is the following series convergent?

![](https://cdn.steemitimages.com/DQmXtExEX41caRVai3Dh9wxPn1gyzqxBgsqW6Etafh3ncv8/image.png)

**Solution:**

![](https://cdn.steemitimages.com/DQmWTXPA6DPc52i2qqESTQ3nyBtLYHCvHa8Qb9T9Fift6LV/image.png)

In either case, lim <sub>n→∞</sub> (1/n<sup>p</sup>) ≠ 0, so the given series diverges by the Test for Divergence also from my earlier video on Infinite Series.

https://peakd.com/mathematics/@mes/infinite-series-definition-examples-geometric-series-harmonics-series-telescoping-sum-more

![](https://cdn.steemitimages.com/DQma6uLTgiTDZyXQvkwLsutJtY5ytTqF3g3tGFD8qSsSoic/image.png)	
	
If p > 0, then the function f(x) = 1/x<sup>p</sup> is clearly continuous, positive, and decreasing on [1, ∞). 

Recall again from my earlier video on improper integrals which I mentioned above that:

https://peakd.com/mathematics/@mes/improper-integrals-example-4-1-x-p

![](https://cdn.steemitimages.com/DQmeKPrrBupcL8Rru6ebqYtrXxC1UQgFAs7HaWGb9FnmgfB/image.png)	

It follows from the Integral Test that the series ∑ 1/n<sup>p</sup> converges if p > 1 and diverges if 0 < p ≤ 1.

Note that for p = 1, this series is the Harmonic Series and which I discussed in my previous Infinite Series video as well.

https://peakd.com/mathematics/@mes/infinite-series-definition-examples-geometric-series-harmonics-series-telescoping-sum-more

![](https://cdn.steemitimages.com/DQmQXHuunhBMx39jnvxFkf1rrHKnpDUEPtevpdNRwg5YKK5/image.png)	

Note that in order to use the Integral Test we need to be able to evaluate ∫<sub>1</sub><sup>∞</sup> f(x) dx and therefore we have to be able to find an antiderivative of f.

Frequently this is difficult or impossible, so we need other tests for convergence too.

The series in Example 2 is called the p-series.

It is important in the rest of this and later videos so we summarize the results of Example 2 for future reference as follows:

---

### Theorem 1: P-Series

The p-series ∑<sup>∞</sup><sub>n=1</sub> 1/n<sup>p</sup> is convergent if p > 1 and divergent if p ≤ 1.

---

## Example 3

(a) The series:

![](https://cdn.steemitimages.com/DQmdn29SRVAKZyyrMrE5tpsDyy4qEK5zV5FNC1QyejqTCkB/image.png)
	
is convergent because it is a p-series with p = 3 > 1.

(b) The series:

![](https://cdn.steemitimages.com/DQmfAyhmVMexqqedveNschwkgCa8khXgb5YadZyCfXwAX26/image.png)

is divergent because it is a p-series with p = 1/3 < 1.

---

Note: We should not infer from the Integral Test that the sum of the series is equal to the value of the integral.

In fact:

![](https://cdn.steemitimages.com/DQmcsbVoUuZ67YSmEAkwm5uXVzkK7kYKEAKx6hg8ZVJhvmz/image.png)

Therefore, in general:

![](https://cdn.steemitimages.com/DQmfPpzvdYbyPwa3xX34hSFcBmA71MpwJ2gCGqdaZabRXyz/image.png)

---

## Example 4

Determine whether the following series converges or diverges:

![](https://cdn.steemitimages.com/DQmS1uPfrbWVvsQZf8feHhAxmfsBMpjXAkSp3EBkJCeSdhq/image.png)

**Solution:**

The function f(x) = (ln x)/x is positive and continuous for x > 1 because the logarithm function is continuous.

But it is not obvious whether or not f is decreasing, so we compute its derivative:

![](https://cdn.steemitimages.com/DQmdayXDs2KfHqAvPECytiEaVTGwLRCezoU3d3rEfid54M7/image.png)

![](https://cdn.steemitimages.com/DQmRKmBoXybkkyrw2Ezav79ZxJgsfAHsAsaaLxB2eseE5hP/image.png)

It follows that f is decreasing when x > e and so we can apply the Integral Test:

![](https://cdn.steemitimages.com/DQmWL5A2wZV2vPKHsaQKemL25mR1QLLiKzaMT8AQHCvCn4Z/image.png)

Since this improper integral is divergent, the series ∑ (ln n)/n is also divergent by the Integral Test.

---

# Estimating the Sum of a Series

Suppose we have been able to use the Integral Test to show that a series ∑a<sub>n</sub> is convergent and we now want to find an approximation to the sum s of the series.

Of course, any partial sum s<sub>n</sub> is an approximation to s because lim <sub>n→∞</sub> s<sub>n</sub> = s.

But how good is such an approximation?

To find out, we need to estimate the size of the remainder:

![](https://cdn.steemitimages.com/DQma5PYT8ycZtbTewGvjDtw6fH46K4AFBKGJQYm7U444kZx/image.png)

The remainder R<sub>n</sub> is the error made when s<sub>n</sub>, the sum of the first n terms, is used as an approximation to the total sum.

We use the same notation and ideas as in the Integral Test, assuming that f is decreasing on [n, ∞).

Comparing the areas of the rectangles with the area under y = f(x) for x > n in the figure below, we see that:

![](https://cdn.steemitimages.com/DQmfPwd6WPLrv5569Buur2nwvvNPUxUAjfNCxo1Fx7zTYQB/image.png)

Similarly, we see from the following figure that:

![](https://cdn.steemitimages.com/DQmTExrL9yGAerYToiFuYovyTPJf7sRAhvLDz31mCCWUKDn/image.png)

So we have proved the following error estimate:

---

## Theorem 2: Remainder Estimate for the Integral Test

Suppose f(k) = a<sub>k</sub> , where f is a continuous, positive, decreasing function for x ≥ n and ∑ a<sub>n</sub> is convergent.

![](https://cdn.steemitimages.com/DQmZHffg9xcVnKdU5RfbtXrWpr4doDAEwiSrtJFMPnzLw4z/image.png)

---

## **Example 5**

(a) Approximate the sum of the series ∑ 1/n<sup>3</sup> by using the sum of the first 10 terms.

Estimate the error involved in this approximation.

(b) How many terms are required to ensure that the sum is accurate to within 0.0005?

**Solution:**

In both parts (a) and (b) we need to know  ∫<sub>n</sub><sup>∞</sup> f(x) dx. 

With f(x) = 1/x<sup>3</sup>, which satisfies the conditions of the Integral Test, we have:

![](https://cdn.steemitimages.com/DQmXvo8BVQz9eV1fyUab1Son1H6urtP37wpFtnR8xe8Aw1q/image.png)

Calculation Check: s<sub>10</sub> = 1/1^3 + 1/2^3 + 1/3^3 + 1/4^3 + 1/5^3 + 1/6^3 + 1/7^3 + 1/8^3 + 1/9^3 + 1/10^3 = 1.1975.

According to the remainder estimate in Theorem 2, we have:

![](https://cdn.steemitimages.com/DQmX4mWHcakQzfbRD3F49qeUp2hFiJ88WaRQG5YaEcnv17B/image.png)

So the size of the error is at most 1/200 = 0.005.

(b) Accuracy to within 0.0005 means that we have to find a value of n such that R<sub>n</sub> ≤ 0.0005.

![](https://cdn.steemitimages.com/DQmXpCs3oqtZCLuaWscXjZ9z4WPRXw1QswNueDZFYJgmSnL/image.png)

Solving this inequality, we get:

![](https://cdn.steemitimages.com/DQmXEu1vUoyfzqQQtU3i3iTV8Ui5yxa1Ussc3jSvSozvWBP/image.png)

Calculation Check: 1000^(1/2) = 31.6228. 

We need 32 terms to ensure accuracy to within 0.0005.

---

## Theorem 3

If we add s<sub>n</sub> to each side of the inequalities in Theorem 2, we get:

![](https://cdn.steemitimages.com/DQmQEXawZWaB4tqFfrW8hCgT5Hk9NGf4wP4YanLFw3dmYXu/image.png)

---

The inequalities in Theorem 3 give a lower bound and an upper bound for s.

They provide a more accurate approximation to the sum of the series than the partial sum s<sub>n</sub> does.

## Example 6:

Use Theorem 3 with n = 10 to estimate the sum of the following series:

![](https://cdn.steemitimages.com/DQmRkMho8WXt1UUH81HoTrRGxALNXnQoVdKDRM8Zxj8kz5N/image.png)

**Solution:**

The inequalities in Theorem 3 become:

![](https://cdn.steemitimages.com/DQmUTvMyQjLqv5qDD9tgXFgTEQKR6hT2xCXAkf41T1JVcim/image.png)

From Example 5 we know that:

![](https://cdn.steemitimages.com/DQmQ5AHuiHhvWgsoLVSx9e8nFeEtSxBMWrUbWfYPSAgp1qQ/image.png)

Using s<sub>10</sub> ≈ 1.197532 (note the extra 32 is just a more fine tuned calculation my calculus book uses which my OneNote automatic calculator cuts off), we get:

1.201664 ≤ s ≤ 1.202532

Calculation Check: 

- 1.197532 + 1/(2*11^2) = 1.201664 
- 1.197532 + 1/(2*10^2) = 1.202532  

If we approximate s by the midpoint of this interval, then the error is at most half the length of the interval.

The interval length is: 1.202532 - 1.201664 = 0.000868.

The midpoint or average value is (1.201664+1.202532)/2 = 1.202098 ≈ 1.2021.

Thus, the max error is half the interval length: 0.000868/2 = 0.000434 < 0.0005.

So:

![](https://cdn.steemitimages.com/DQmWBoAofPu2RxRtvMkgjd7LJUDJFpu4Cbcz5wHc8F5SwsQ/image.png)

If we compare Example 6 with Example 5, we see that the improved estimate in Theorem 3 can be much better than the estimate s ≈ s<sub>n</sub>.

To make the error smaller than 0.0005 we had to use 32 terms in Example 5 but only 10 terms in Example 6.

---

# Proof of the Integral Test

We have already seen the basic idea behind the proof of the Integral Test in earlier figures for the series ∑ 1/n<sup>2</sup> and ∑ 1/n<sup>1/2</sup>. 

For a general series ∑ a<sub>n</sub>, look at the following figures.

The area of the first rectangle in Figure 1 is the value of f at the right endpoint of [1, 2], that is, f(2) = a<sub>2</sub>.

So, comparing the areas of the rectangles with the area under y = f(x) from 1 to n, we see that:

**Figure 1: Rectangles below f(x)**

![](https://cdn.steemitimages.com/DQmeEz9VWD8Q1NH5g2vv8hxirxYRuCVBJrttcoHLBqbs3L6/image.png)

Notice that this inequality depends on the fact that f is decreasing.

Likewise Figure 2 shows that:

**Figure 2: Rectangles above f(x)**

![](https://cdn.steemitimages.com/DQmaLSG2pnxUPv8ynHMS5Vw7Y3hUfEWRDXdBqWbX6xetGfy/image.png)

Thus we have two scenarios:

(i) If  ∫<sub>1</sub><sup>∞</sup> f(x) dx is convergent, then Figure 1 gives:

![](https://cdn.steemitimages.com/DQmUQW5X3u1Ex6JmdjmtEkigfMDLP3TAdYa3KrTK3vKbe45/image.png)

Since s<sub>n</sub> ≤ M for all n, the sequence {s<sub>n</sub>} is bounded above.

![](https://cdn.steemitimages.com/DQmZfgQAorDKW9zPDpe7C5D6GstELNYswiX1CnDAo7JUv5E/image.png)

Thus {s<sub>n</sub>} is an increasing bounded sequence and so it is convergent by the Monotonic Sequence Theorem, mentioned earlier above from my Infinite Sequences video.

This means that ∑ a<sub>n</sub> is convergent.

(ii) If ∫<sub>1</sub><sup>∞</sup> f(x) dx is divergent, then ∫<sub>1</sub><sup>n</sup> f(x) dx → ∞ as n→∞ because f(x) ≥ 0.

But Figure 2 gives:

![](https://cdn.steemitimages.com/DQmP5kcvo9EWiRpkKizxyTVyiL6KHB5uwzZTfVwQx21kgA8/image.png)

This implies that s<sub>n</sub> → ∞ and so ∑ a<sub>n</sub> diverges.

---

# Sections Playlist and Thumbnails

[Notes](https://peakd.com/mathematics/@mes/infinite-sequences-and-series-the-integral-test-and-estimate-of-sums) - [Playlist](https://www.youtube.com/playlist?list=PLTXCLnbwZspA) - [Sequences and Series](https://www.youtube.com/playlist?list=PLai3U8-WIK0EXHAJ3vRg0T_kKEyPah1Lz) - [MES Links](https://mes.fm/links)

## The Integral Test and Estimate of Sums

▶️ Watch on 3Speak - [YouTube](https://youtu.be/geCSM3vm6eI) -  [Odysee](https://odysee.com/@mes:8/infinite-sequences-and-series-the:9) - [BitChute](https://www.bitchute.com/video/4e41L1QWqvI5/) - [Rumble](https://rumble.com/v1znbb8-infinite-sequences-and-series-the-integral-test-and-estimate-of-sums.html) - [PDF Notes](https://1drv.ms/b/s!As32ynv0LoaIh-81BgKD2GACAGwsDA) - [Excel File](https://1drv.ms/x/s!As32ynv0LoaIh-wyl_SMrkmlNx1E2Q) - [Notes](https://peakd.com/mathematics/@mes/infinite-sequences-and-series-the-integral-test-and-estimate-of-sums)

![The Integral Test and Estimates of Sums.jpeg](https://cdn.steemitimages.com/DQmNvQkR5NzCrZyRTbNPWUxjuDep93hAi9EY6jPDMyGDFuw/The%20Integral%20Test%20and%20Estimates%20of%20Sums.jpeg)

## Introduction to the Integral Test and Estimating Sums of Infinite Series

[3Speak](https://3speak.tv/watch?v=mes/introduction-to-the-integra-690) - [YouTube](https://youtu.be/w9ybsAmqv_g) -  [Telegram](https://t.me/meslinks/35284)

![1 Introduction Integral Test.png](https://images.hive.blog/DQmWwgYVksSPfELpZp6vxqKrXuooopHDrMVkyB4uRSHs2ps/image)

## The Integral Test + Example on Convergence of a Series

[3Speak](https://3speak.tv/watch?v=mes/the-integral-test--example-744) - [YouTube](https://youtu.be/JVWNsQI5ABI) -  [Telegram](https://t.me/meslinks/35290)

![2 Integral Test.png](https://images.hive.blog/DQmc3mbrp5bJdDxuzvQpgnndeQPLZ6mchyzx2BqAWTGXLh7/image)

## The p-Series ∑ 1/n^p is convergent if p is greater than 1

[3Speak](https://3speak.tv/watch?v=mes/the-p-series--1np-is-conver-363) - [YouTube](https://youtu.be/64ltC272FSQ) -  [Telegram](https://t.me/meslinks/35304)

![3 p Series.png](https://images.hive.blog/DQmZXzMK1vbjCaRiB9eLaDNXwsSP3MrsKL7pgzmgVtvk6vT/image)

## Example 4: Series with terms (ln n)/n diverges by the Integral Test

[3Speak](https://3speak.tv/watch?v=mes/example-4-series-with-terms-999) - [YouTube](https://youtu.be/gixwd86FKXU) -  [Telegram](https://t.me/meslinks/35324)

![4 Example 4 ln x.png](https://images.3speak.tv/images/1786125636627-c8f559f7b77abeea.webp)

## Remainder Estimate for the Integral Test + Example

[3Speak](https://3speak.tv/watch?v=mes/remainder-estimate-for-the-261) - [YouTube](https://youtu.be/c-meHMrNVJQ) - [Telegram](https://t.me/meslinks/35342)

![5 Estimating Sums.png](https://images.3speak.tv/images/1786394303630-bb09265bb6713cca.webp)

## Estimating Sum of Series as the Midpoint is a much better Approximation than the Partial Sum

▶️ [3Speak](https://3speak.tv/watch?v=mes/estimating-sum-of-series-as-264) - [YouTube](https://youtu.be/P4mpo69fcrM) - [Telegram](https://t.me/meslinks/35357)

![6 Estimating Sums Better Method.png](https://images.3speak.tv/images/1786512138087-5a580e123f0efbe9.webp)

---

### MES Links: https://mes.fm/links

---